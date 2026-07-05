const User = require('../models/User');
const CleaningTask = require('../models/CleaningTask');
const Notification = require('../models/Notification');

const GAP_DAYS = 10;

function addDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

// Reassigns rotationIndex to all active members by who is most "due"
// to clean next — i.e. ascending by lastCleanedAt, with members who
// have never cleaned (null) sorted to the front so a new member gets
// their first turn immediately.
//
// This guarantees a stable round-robin:
//   * After member A cleans, A's lastCleanedAt jumps to "now" and
//     they go to the back of the line.
//   * Whichever active member has the oldest lastCleanedAt becomes
//     rotationIndex 0, and the next CleaningTask created for them
//     lands GAP_DAYS out from today.
//   * Admins are always skipped — they oversee the rotation but
//     never clean.
async function reflowRotation() {
  // lastCleanedAt: 1 puts null (never cleaned) first, then oldest -> newest.
  // _id is the tiebreaker so two members who both never cleaned get a
  // deterministic order instead of jiggling between calls.
  const activeUsers = await User.find({ active: true, role: 'member' })
    .sort({ lastCleanedAt: 1, _id: 1 });

  // Reset admins' rotationIndex too, so any stale value from before
  // they were promoted doesn't leak into the order.
  await User.updateMany({ active: true, role: 'admin' }, { $set: { rotationIndex: null } });
  await Promise.all(
    activeUsers.map((u, i) => User.findByIdAndUpdate(u._id, { rotationIndex: i }))
  );
  return activeUsers;
}

// Generates the next CleaningTask for every active member, spaced
// GAP_DAYS apart starting from `startDate` (defaults to today).
// Idempotent: any pre-existing future-task for the same member that
// doesn't match `today + idx * GAP_DAYS` is deleted and recreated.
// Approved (historical) tasks are left alone so the audit trail
// survives. Admins are skipped — see reflowRotation.
//
// "next N days" rule: today's date at midnight UTC is the anchor.
// Member at rotationIndex 0 cleans today; idx 1 cleans +GAP_DAYS;
// idx 2 cleans +2*GAP_DAYS, and so on. Adding a new member bumps
// everyone one slot later — no rotation re-tiling surprises.
async function ensureUpcomingTasks(startDate = new Date()) {
  const activeUsers = await reflowRotation();

  // Anchor "today" at UTC midnight so a cron tick at 8:05am and one
  // at 8:55am both schedule against the same day (avoids sub-day
  // drift between runs).
  const anchor = new Date(startDate);
  anchor.setUTCHours(0, 0, 0, 0);

  const created = [];
  for (const user of activeUsers) {
    const expectedDate = addDays(anchor, user.rotationIndex * GAP_DAYS);

    // Drop any pre-existing open future task that doesn't match the
    // expected date. We compare on the UTC-midnight boundary so
    // off-by-a-few-hours old tasks don't survive across a reflow.
    const stale = await CleaningTask.find({
      assignedTo: user._id,
      status: { $in: ['scheduled', 'notified', 'pending_review'] }
    });
    for (const t of stale) {
      const tDay = new Date(t.scheduledDate);
      tDay.setUTCHours(0, 0, 0, 0);
      if (tDay.getTime() !== expectedDate.getTime()) {
        await CleaningTask.deleteOne({ _id: t._id });
      }
    }

    // If an open task already exists on the correct date, leave it.
    const existingOnDate = await CleaningTask.findOne({
      assignedTo: user._id,
      status: { $in: ['scheduled', 'notified', 'pending_review'] }
    });
    if (existingOnDate) {
      const exDay = new Date(existingOnDate.scheduledDate);
      exDay.setUTCHours(0, 0, 0, 0);
      if (exDay.getTime() === expectedDate.getTime()) continue;
    }

    const task = await CleaningTask.create({ assignedTo: user._id, scheduledDate: expectedDate });
    created.push(task);
  }
  return created;
}

// Run daily (see jobs/cleaningReminderJob.js): finds tasks whose
// scheduledDate has arrived and moves them scheduled -> notified,
// creating the alert for the assigned member.
async function sendDueNotifications() {
  const now = new Date();
  const dueTasks = await CleaningTask.find({
    status: 'scheduled',
    scheduledDate: { $lte: now }
  }).populate('assignedTo', 'name');

  for (const task of dueTasks) {
    task.status = 'notified';
    await task.save();

    await Notification.create({
      recipient: task.assignedTo._id,
      type: 'cleaning_turn',
      message: `It's your turn to clean the toilet today.`,
      relatedType: 'CleaningTask',
      relatedId: task._id
    });
  }
  return dueTasks.length;
}

// Member action: marks their task done at any time, moving it into
// the admin's review queue. No schedule gate — anyone can click
// "cleaned" whenever they finish, and the admin gets the approval
// request right away.
async function markTaskDone(taskId, userId) {
  const task = await CleaningTask.findById(taskId);
  if (!task) throw new Error('Task not found');
  if (task.assignedTo.toString() !== userId.toString()) {
    throw new Error('You can only complete your own cleaning task');
  }
  if (task.status === 'approved') {
    throw new Error('This task is already approved');
  }

  task.status = 'pending_review';
  task.completedAt = new Date();

  // Notify every active admin so the approval request reaches them
  // through the bell icon. Done before save so a save failure doesn't
  // leave a notification without a state change.
  const User = require('../models/User');
  const Notification = require('../models/Notification');
  const member = await User.findById(userId).select('name');
  const admins = await User.find({ active: true, role: 'admin' }).select('_id');
  await Notification.insertMany(
    admins.map((a) => ({
      recipient: a._id,
      type: 'cleaning_pending_approval',
      message: `${member?.name || 'A member'} marked their cleaning as done — awaiting your approval.`,
      relatedType: 'CleaningTask',
      relatedId: task._id
    }))
  );

  await task.save();
  return task;
}

// Admin action: approve closes the task and generates the member's
// next turn. Reject sends it back with a note and re-notifies.
async function reviewTask(taskId, adminId, decision, note = '') {
  const task = await CleaningTask.findById(taskId);
  if (!task) throw new Error('Task not found');
  if (task.status !== 'pending_review') {
    throw new Error(`Cannot review a task in status "${task.status}"`);
  }

  task.reviewedAt = new Date();
  task.reviewedBy = adminId;

  if (decision === 'approve') {
    task.status = 'approved';
    await User.findByIdAndUpdate(task.assignedTo, { lastCleanedAt: task.completedAt });

    // Drop any other open tasks for this member on the same day or
    // earlier — they're stale duplicates left behind by previous
    // flow bugs. Keeping them around would make the dashboard still
    // think it's the member's turn after approval.
    await CleaningTask.deleteMany({
      _id: { $ne: task._id },
      assignedTo: task.assignedTo,
      scheduledDate: { $lte: task.scheduledDate },
      status: { $in: ['scheduled', 'notified', 'pending_review'] }
    });

    // Re-flow the rotation so the just-approved member drops to the
    // back of the line. The next cleaner's heads-up banner depends
    // on their existing scheduled task landing within the 3-day
    // window of today's approval, OR on them being rotationIndex 0
    // (next-up) — both handled in /api/cleaning-status.
    const activeUsers = await reflowRotation();
    const me = activeUsers.find((u) => u._id.toString() === task.assignedTo.toString());
    const myIndex = me ? me.rotationIndex : 0;
    const scheduledDate = addDays(new Date(), myIndex * GAP_DAYS);
    // Only create a new task if this member doesn't already have a
    // future one queued (avoids dupes if ensureUpcomingTasks is also
    // running on the daily cron).
    const existingFuture = await CleaningTask.findOne({
      assignedTo: task.assignedTo,
      scheduledDate: { $gte: new Date() },
      status: { $in: ['scheduled', 'notified', 'pending_review'] }
    });
    if (!existingFuture) {
      await CleaningTask.create({ assignedTo: task.assignedTo, scheduledDate });
    }
  } else if (decision === 'reject') {
    task.status = 'rejected';
    task.rejectionNote = note;
    task.rejectionCount += 1;
    await Notification.create({
      recipient: task.assignedTo,
      type: 'cleaning_rejected',
      message: note || 'Your cleaning was not approved — please redo it.',
      relatedType: 'CleaningTask',
      relatedId: task._id
    });
  } else {
    throw new Error('decision must be "approve" or "reject"');
  }

  await task.save();
  return task;
}

module.exports = {
  reflowRotation,
  ensureUpcomingTasks,
  sendDueNotifications,
  markTaskDone,
  reviewTask,
  GAP_DAYS
};
