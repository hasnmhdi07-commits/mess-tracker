const express = require('express');
const CleaningTask = require('../models/CleaningTask');
const cleaningRotationService = require('../services/cleaningRotationService');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// All guests can see whose turn is coming. Only the assigned member
// (or an admin) can mark something cleaned; only admins can review.
// Schedule/stats/pending-review reads are public so the home marquee
// and the Cleaning page work without a JWT.

// Admin-only manual assignment of a cleaning task for a specific member/date.
router.post('/assign', requireAuth, requireAdmin, async (req, res) => {
  const { assignedTo, scheduledDate } = req.body;

  if (!assignedTo || !scheduledDate) {
    return res.status(400).json({ error: 'assignedTo and scheduledDate are required' });
  }

  const User = require('../models/User');
  const member = await User.findOne({ _id: assignedTo, active: true, role: 'member' });
  if (!member) {
    return res.status(400).json({ error: 'Member not found' });
  }

  const day = new Date(scheduledDate);
  if (Number.isNaN(day.getTime())) {
    return res.status(400).json({ error: 'scheduledDate is invalid' });
  }
  day.setUTCHours(0, 0, 0, 0);

  const nextDay = new Date(day);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);

  await CleaningTask.deleteMany({
    scheduledDate: { $gte: day, $lt: nextDay },
    status: { $in: ['scheduled', 'notified', 'pending_review', 'rejected'] }
  });

  const task = await CleaningTask.create({
    assignedTo: member._id,
    scheduledDate: day,
    status: 'scheduled'
  });

  const created = await CleaningTask.findById(task._id).populate('assignedTo', 'name');
  res.json(created);
});

// Full upcoming schedule — visible to everyone.
router.get('/schedule', async (req, res) => {
  const tasks = await CleaningTask.find({
    status: { $in: ['scheduled', 'notified', 'pending_review'] }
  })
    .populate('assignedTo', 'name')
    .sort({ scheduledDate: 1 });
  res.json(tasks);
});

// Pending approvals — the AdminMembers/Cleaning page reads this on
// every poll. Guarded to admins only.
router.get('/pending-review', requireAuth, requireAdmin, async (req, res) => {
  const tasks = await CleaningTask.find({ status: 'pending_review' }).populate('assignedTo', 'name');
  res.json(tasks);
});

// POST /api/cleaning/:id/complete — the assigned member (or an admin)
// marks their own task done. The actor is taken from JWT or X-Actor-Id.
router.post('/:id/complete', requireAuth, async (req, res) => {
  try {
    const task = await cleaningRotationService.markTaskDone(req.params.id, req.user._id);
    res.json(task);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Per-member approved-cleaning count for a chosen month.
router.get('/stats', async (req, res) => {
  const monthStr = req.query.month || (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  })();

  const [year, month] = monthStr.split('-').map(Number);
  if (!year || !month || month < 1 || month > 12) {
    return res.status(400).json({ error: 'month must be YYYY-MM' });
  }
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const User = require('../models/User');
  const [activeUsers, approvedTasks] = await Promise.all([
    User.find({ active: true, role: 'member' }, 'name').sort({ name: 1 }),
    CleaningTask.find({
      status: 'approved',
      scheduledDate: { $gte: start, $lt: end }
    })
      .populate('assignedTo', 'name')
      .sort({ scheduledDate: 1 })
  ]);

  const perMember = activeUsers.map((u) => ({ id: u._id.toString(), name: u.name, count: 0, dates: [] }));
  const index = new Map(perMember.map((m) => [m.id, m]));

  for (const t of approvedTasks) {
    if (!t.assignedTo) continue;
    const slot = index.get(t.assignedTo._id.toString());
    if (!slot) continue;
    slot.count += 1;
    slot.dates.push(t.scheduledDate.toISOString().slice(0, 10));
  }

  res.json({ month: monthStr, total: approvedTasks.length, perMember });
});

router.patch('/:id/review', requireAuth, requireAdmin, async (req, res) => {
  const { decision, note } = req.body; // decision: 'approve' | 'reject'
  try {
    const task = await cleaningRotationService.reviewTask(req.params.id, req.user._id, decision, note);
    res.json(task);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
