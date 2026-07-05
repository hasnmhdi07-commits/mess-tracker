const express = require('express');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const cleaningRotationService = require('../services/cleaningRotationService');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// Public: anyone can list the active members so guests land on a populated dashboard.
// We exclude admins from the public roster because admins are observers on
// the write paths — the per-page "Submit for" picker must never let the
// actor target an admin user (the backend rejects that with 403).
// Admin still has full access via /api/users/admin-only below.
router.get('/', async (req, res) => {
  const users = await User.find({ active: true, role: 'member' }).select('-passwordHash');
  res.json(users);
});

// Admin-only roster (includes admins) — used by /admin/members and any
// internal page that needs to display admin identities.
router.get('/admin-only', requireAuth, requireAdmin, async (_req, res) => {
  const users = await User.find({ active: true }).select('-passwordHash');
  res.json(users);
});

// Open write: add a new member. We intentionally do NOT require
// admin here — anyone in the house (including the admin via their
// member identity) can add someone new. Only `name` is required —
// the admin can later attach email/password/phone if the member
// wants a direct login. For guest-only members we synthesize a
// non-colliding email and leave the password empty.
router.post('/', requireAuth, async (req, res) => {
  const { name, email, password, role = 'member', phone } = req.body;
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'name is required' });
  }

  // Accept + and digits/spaces only when provided — actual carrier
  // formatting is the SMS provider's job, not ours at the boundary.
  if (phone && !/^\+?[\d\s-]{7,20}$/.test(phone)) {
    return res.status(400).json({ error: 'phone looks invalid (use 7-20 digits, optional +)' });
  }

  try {
    // For guest-only members (the common case now) the admin doesn't
    // provide an email, so we craft a unique synthetic one based on
    // the ObjectId. The sparse-unique index on User.email is still
    // satisfied.
    const syntheticId = new (require('mongoose').Types.ObjectId)().toString();
    const finalEmail = email && String(email).trim()
      ? String(email).trim().toLowerCase()
      : `${syntheticId}@mess.local`;

    const passwordHash = password ? await bcrypt.hash(password, 10) : '';

    const user = await User.create({
      name: String(name).trim(),
      email: finalEmail,
      phone: phone ? String(phone).trim() : '',
      passwordHash,
      role
    });

    // New member needs a place in the cleaning rotation immediately.
    await cleaningRotationService.reflowRotation();
    await cleaningRotationService.ensureUpcomingTasks();

    res.status(201).json({
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role
    });
  } catch (err) {
    // Most common case: duplicate email (unique index on User.email).
    if (err && err.code === 11000) {
      return res.status(409).json({ error: `email already in use: ${email}` });
    }
    if (err && err.name === 'ValidationError') {
      const fields = Object.keys(err.errors || {});
      return res.status(400).json({ error: `invalid ${fields.join(', ') || 'input'}: ${err.message}` });
    }
    console.error('[userRoutes] create failed:', err);
    res.status(500).json({ error: `Could not add member: ${err.message}` });
  }
});

// Soft delete — we keep history, just deactivate and pull them out of
// future rotation/meal cycles. Open to any signed-in user.
router.delete('/:id', requireAuth, async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { active: false, leftAt: new Date() },
    { new: true }
  );
  if (!user) return res.status(404).json({ error: 'User not found' });

  await cleaningRotationService.reflowRotation();
  await cleaningRotationService.ensureUpcomingTasks();

  res.json({ message: `${user.name} removed`, id: user._id });
});

module.exports = router;
