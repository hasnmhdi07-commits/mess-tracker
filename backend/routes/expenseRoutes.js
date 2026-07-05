const express = require('express');
const Expense = require('../models/Expense');
const Deposit = require('../models/Deposit');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Resolves the on-behalf-of subject. Returns { subjectId, error } so the
// caller can pick status codes without us burying them in try/catch.
async function resolveSubject(req) {
  const User = require('../models/User');
  const { onBehalfOf } = req.body || {};

  if (onBehalfOf && onBehalfOf !== String(req.user._id)) {
    if (req.user.role !== 'admin') {
      return { error: { status: 403, message: 'Only admins can post expenses on behalf of another member' } };
    }
    const subject = await User.findById(onBehalfOf);
    if (!subject || !subject.active) {
      return { error: { status: 400, message: 'onBehalfOf points to an unknown or inactive member' } };
    }
    if (subject.role === 'admin') {
      return { error: { status: 400, message: 'Admins cannot be the paidBy on a bazar expense' } };
    }
    return { subjectId: subject._id };
  }

  if (req.user.role !== 'member') {
    return { error: { status: 403, message: 'Members only — admins cannot submit expenses' } };
  }
  return { subjectId: req.user._id };
}

// ──────────────────────────────────────────────────────────────────────
// Expenses (bazar spend)
// ──────────────────────────────────────────────────────────────────────

// GET /api/expenses — house-wide list, newest first. Public so the
// Expenses page can show "Recent bazar expenses" without login.
router.get('/expenses', async (_req, res) => {
  try {
    const rows = await Expense.find()
      .sort({ date: -1 })
      .populate('paidBy', 'name')
      .limit(200)
      .lean();
    res.json(rows);
  } catch (err) {
    console.error('[expenses] GET failed', err);
    res.status(500).json({ error: 'Could not load expenses' });
  }
});

// POST /api/expenses — log a bazar expense. { date, amount, note, onBehalfOf }
router.post('/expenses', requireAuth, async (req, res) => {
  try {
    const { date, amount, note = '' } = req.body || {};
    if (!date || amount == null) return res.status(400).json({ error: 'date and amount are required' });

    const { subjectId, error } = await resolveSubject(req);
    if (error) return res.status(error.status).json({ error: error.message });

    const exp = await Expense.create({
      paidBy: subjectId,
      date: new Date(date),
      amount,
      note
    });
    res.status(201).json(exp);
  } catch (err) {
    console.error('[expenses] POST failed', err);
    res.status(500).json({ error: 'Could not save expense' });
  }
});

// ──────────────────────────────────────────────────────────────────────
// Deposits
// ──────────────────────────────────────────────────────────────────────

// GET /api/deposits/member/:memberId — public so the Expenses page can
// show "their deposits" without login.
router.get('/deposits/member/:memberId', async (req, res) => {
  try {
    const rows = await Deposit.find({ user: req.params.memberId })
      .sort({ date: -1 })
      .limit(60)
      .lean();
    res.json(rows);
  } catch (err) {
    console.error('[deposits] GET /member/:memberId failed', err);
    res.status(500).json({ error: 'Could not load deposits' });
  }
});

// POST /api/deposits — fund deposit. { date, amount, note, onBehalfOf }
router.post('/deposits', requireAuth, async (req, res) => {
  try {
    const { date, amount, note = '' } = req.body || {};
    if (!date || amount == null) return res.status(400).json({ error: 'date and amount are required' });

    const { subjectId, error } = await resolveSubject(req);
    if (error) return res.status(error.status).json({ error: error.message });

    const dep = await Deposit.create({
      user: subjectId,
      date: new Date(date),
      amount,
      note
    });
    res.status(201).json(dep);
  } catch (err) {
    console.error('[deposits] POST failed', err);
    res.status(500).json({ error: 'Could not save deposit' });
  }
});

module.exports = router;
