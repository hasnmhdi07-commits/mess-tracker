const express = require('express');
const mealRateService = require('../services/mealRateService');
const Notification = require('../models/Notification');
const CleaningTask = require('../models/CleaningTask');
const User = require('../models/User');
const { requireActor } = require('../middleware/auth');

const router = express.Router();

// All dashboard reads work for guests and admins. Guest requests carry
// X-Actor-Id (the picked member); admin requests carry Authorization.
// Per-member endpoints below accept ?for=<memberId> so the Dashboard
// can show "you" without forcing the viewer to log in.

// Home view: this month's meal rate + everyone's balance.
// e.g. GET /api/summary/2026-07
router.get('/summary/:month', async (req, res) => {
  const summary = await mealRateService.getMonthSummary(req.params.month);
  res.json(summary);
});

// Per-day meal breakdown for the Dashboard "This month" section.
// ?month=YYYY-MM scopes to a specific month; falls back to last 7 days.
router.get('/meals/recent', async (req, res) => {
  const month = typeof req.query.month === 'string' ? req.query.month : null;
  const data = await mealRateService.getRecentMealDetails(7, month);
  res.json({ month: month || null, ...data });
});

// Cleaning status for the dashboard marquee. ?for=<memberId> scopes
// the marquee to a chosen member so guests (and admins viewing-as)
// see "It's YOUR turn" instead of the runtime actor.
// Picked-member marquee stays calm: only show "heads up" 3 days before
// the assigned member's turn. The no-viewer fallback uses the longer
// horizon below so guests always see who's on next, however far out.
const HEADSUP_DAYS = 3;
const ROTATION_HORIZON_DAYS = 365;
router.get('/cleaning-status', async (req, res) => {
  // `asAdmin=1` lets an authenticated admin explicitly opt out of being
  // scoped to themselves — so the marquee can fall back to "next up
  // across the whole rotation" instead of "it's YOUR turn, admin".
  const meId = req.query.asAdmin === '1'
    ? null
    : (req.query.for || (req.user ? req.user._id : null));

  // Active roster — used both as a fallback (no picked member) and to
  // resolve "next up" / "previous" neighbours. Cheap: one indexed find.
  const members = await User.find({ active: true, role: 'member' })
    .sort({ lastCleanedAt: 1, _id: 1 })
    .select('_id name lastCleanedAt');

  const nextTask = await CleaningTask.findOne({
    status: { $in: ['scheduled', 'notified'] }
  })
    .sort({ scheduledDate: 1 })
    .populate('assignedTo', 'name')
    .lean();

  const nextTaskInfo = nextTask && nextTask.assignedTo ? {
    id: nextTask._id.toString(),
    scheduledDate: nextTask.scheduledDate,
    status: nextTask.status,
    headsupName: nextTask.assignedTo.name,
    assignedToName: nextTask.assignedTo.name
  } : null;

  // No `for` and no JWT: surface a generic "who's on next" banner so
  // guests landing on the dashboard still see a useful alert instead
  // of a dead marquee. Picks the earliest-scheduled task across the
  // whole rotation.
  if (!meId) {
    if (!nextTaskInfo) {
      return res.json({
        myTask: null,
        isMyTurn: false,
        headsup: false,
        daysUntilDue: null,
        nextMembers: [],
        previousMember: null,
        rotationSize: members.length,
        headsupName: null,
        nextTaskDate: null
      });
    }
    const now = new Date();
    const scheduled = new Date(nextTaskInfo.scheduledDate);
    const ms = scheduled.getTime() - now.getTime();
    const daysUntilDue = Math.ceil(ms / (1000 * 60 * 60 * 24));
    const headsup = daysUntilDue >= 0 && daysUntilDue <= ROTATION_HORIZON_DAYS;
    return res.json({
      myTask: {
        id: nextTaskInfo.id,
        scheduledDate: nextTaskInfo.scheduledDate,
        status: nextTaskInfo.status,
        assignedToName: nextTaskInfo.assignedToName
      },
      isMyTurn: scheduled <= now,
      headsup: headsup && scheduled > now,
      daysUntilDue,
      nextMembers: [],
      previousMember: null,
      rotationSize: members.length,
      headsupName: nextTaskInfo.headsupName,
      nextTaskDate: nextTaskInfo.scheduledDate
    });
  }

  const myMember = members.find((m) => m._id.toString() === meId.toString());
  const myIdx = myMember ? members.indexOf(myMember) : -1;

  const myTask = await CleaningTask.findOne({
    assignedTo: meId,
    status: { $in: ['scheduled', 'notified', 'pending_review', 'rejected'] }
  })
    .sort({ scheduledDate: 1 })
    .populate('assignedTo', 'name')
    .lean();

  const now = new Date();
  const scheduled = myTask ? new Date(myTask.scheduledDate) : null;

  let daysUntilDue = null;
  if (scheduled) {
    const ms = scheduled.getTime() - now.getTime();
    daysUntilDue = Math.ceil(ms / (1000 * 60 * 60 * 24));
  }

  const isMyTurn =
    !!myTask &&
    ((myTask.status === 'pending_review') ||
     (['scheduled', 'notified', 'rejected'].includes(myTask.status) &&
      scheduled <= now));

  const useHouseNext = !isMyTurn && !!nextTaskInfo;

  const responseTask = useHouseNext
    ? {
        id: nextTaskInfo.id,
        scheduledDate: nextTaskInfo.scheduledDate,
        status: nextTaskInfo.status,
        assignedToName: nextTaskInfo.assignedToName
      }
    : myTask ? {
        id: myTask._id.toString(),
        scheduledDate: myTask.scheduledDate,
        status: myTask.status,
        assignedToName: myTask.assignedTo?.name || null
      } : null;

  const responseIsMyTurn = useHouseNext ? false : isMyTurn;

  const responseHeadsup = useHouseNext
    ? true
    : (!!myTask && !isMyTurn && myTask.status === 'scheduled' && daysUntilDue !== null && daysUntilDue > 0 && daysUntilDue <= HEADSUP_DAYS);

  const responseDaysUntilDue = useHouseNext
    ? Math.ceil((new Date(nextTaskInfo.scheduledDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : daysUntilDue;

  const nextMembers = useHouseNext
    ? []
    : members.slice(myIdx + 1).map((m) => ({ id: m._id.toString(), name: m.name }));

  const previousMember = useHouseNext
    ? null
    : (myIdx > 0 ? { id: members[myIdx - 1]._id.toString(), name: members[myIdx - 1].name } : null);

  res.json({
    myTask: responseTask,
    isMyTurn: responseIsMyTurn,
    headsup: responseHeadsup,
    daysUntilDue: responseDaysUntilDue,
    nextMembers,
    previousMember,
    rotationSize: members.length,
    headsupName: nextTaskInfo?.headsupName || myTask?.assignedTo?.name || null,
    nextTaskDate: nextTaskInfo?.scheduledDate || null
  });
});

// Notifications scoped to ?for=<memberId> (or the resolved actor).
router.get('/notifications', async (req, res) => {
  const meId = req.query.for || (req.user ? req.user._id : null);
  if (!meId) return res.json([]);
  const notifications = await Notification.find({ recipient: meId })
    .sort({ createdAt: -1 })
    .limit(50);
  res.json(notifications);
});

router.patch('/notifications/:id/read', async (req, res) => {
  const meId = req.user ? req.user._id : null;
  if (!meId) return res.status(401).json({ error: 'Pick a member first' });
  const notif = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: meId },
    { read: true, readAt: new Date() },
    { new: true }
  );
  res.json(notif);
});

module.exports = router;
