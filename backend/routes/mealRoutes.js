const express = require('express');
const MealEntry = require('../models/MealEntry');
const { requireAuth, requireActor } = require('../middleware/auth');

const router = express.Router();

// Guest reads: GET /api/meals/member/:memberId — newest first.
// Open to anyone so the Acting As bar's "Recent entries" table works
// without a JWT. The memberId is just a read key — there's nothing
// sensitive about how many meals someone ate.
router.get('/member/:memberId', async (req, res) => {
  try {
    const rows = await MealEntry.find({ user: req.params.memberId })
      .sort({ date: -1 })
      .limit(60)
      .lean();
    res.json(rows);
  } catch (err) {
    console.error('[meals] GET /member/:memberId failed', err);
    res.status(500).json({ error: 'Could not load meal history' });
  }
});

// Legacy: GET /api/meals/mine — caller's history (uses actor from JWT or
// X-Actor-Id). Kept so any older callsite still works.
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const rows = await MealEntry.find({ user: req.user.id })
      .sort({ date: -1 })
      .limit(60)
      .lean();
    res.json(rows);
  } catch (err) {
    console.error('[meals] GET /mine failed', err);
    res.status(500).json({ error: 'Could not load meal history' });
  }
});

// POST /api/meals — submit a meal entry.
// Body: { date, breakfast, lunch, dinner, skipped, skipReason, onBehalfOf }
//   - actor (req.user) must be an active member (JWT or X-Actor-Id).
//   - onBehalfOf decides whose entry this is.
//     If the actor IS the onBehalfOf member, fine (member posting their own).
//     If the actor is an admin, they can post for any active member.
router.post('/', requireAuth, async (req, res) => {
  try {
    const {
      date,
      breakfast = 0,
      lunch = 0,
      dinner = 0,
      skipped = false,
      skipReason = '',
      onBehalfOf
    } = req.body;

    if (!date) return res.status(400).json({ error: 'date is required' });

    // Resolve the subject of the entry.
    const User = require('../models/User');
    let subjectId;
    if (onBehalfOf && onBehalfOf !== String(req.user._id)) {
      if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Only admins can post meals on behalf of another member' });
      }
      const subject = await User.findById(onBehalfOf);
      if (!subject || !subject.active) {
        return res.status(400).json({ error: 'onBehalfOf points to an unknown or inactive member' });
      }
      // Refuse to let an admin inflate the meal rate by posting for admins
      // — admins are observers, not meal-eaters.
      if (subject.role === 'admin') {
        return res.status(400).json({ error: 'Admins cannot have meal entries' });
      }
      subjectId = subject._id;
    } else {
      // Self-post path: actor must be a regular member.
      if (req.user.role !== 'member') {
        return res.status(403).json({ error: 'Members only — admins cannot submit entries' });
      }
      subjectId = req.user._id;
    }

    const update = {
      breakfast,
      lunch,
      dinner,
      skipped,
      skipReason: skipped ? skipReason : ''
    };

    const entry = await MealEntry.findOneAndUpdate(
      { user: subjectId, date: new Date(date) },
      { $set: update, $setOnInsert: { user: subjectId, date: new Date(date) } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    res.status(201).json(entry);
  } catch (err) {
    console.error('[meals] POST failed', err);
    res.status(500).json({ error: 'Could not save meal entry' });
  }
});

module.exports = router;
