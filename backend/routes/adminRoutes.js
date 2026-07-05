// Admin-only operations that don't fit cleanly under /users or /cleaning.
// Mounted at /api/admin in app.js, so every route here is implicitly
// gated by requireAuth + requireAdmin.
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const closeMonthService = require('../services/closeMonthService');
const autoFillMealsService = require('../services/autoFillMealsService');

const router = express.Router();
router.use(requireAuth, requireAdmin);

// POST /api/admin/close-month { month: 'YYYY-MM' }
// Archives the month's summary to MonthlyClose, then drops every
// MealEntry / Expense / Deposit / Notification. Cleaning tasks and
// rotation are deliberately untouched.
router.post('/close-month', async (req, res) => {
  const { month } = req.body || {};
  if (!month) return res.status(400).json({ error: 'month is required (YYYY-MM)' });
  try {
    const result = await closeMonthService.closeMonth(month, req.user._id);
    res.json(result);
  } catch (err) {
    // Duplicate-key on the unique `month` index means someone already
    // closed that month. Surface a clean 409 instead of a 500.
    if (err && err.code === 11000) {
      return res.status(409).json({ error: `${month} has already been closed` });
    }
    const status = err.status || 500;
    if (status >= 500) console.error('[close-month] failed:', err);
    res.status(status).json({ error: err.message || 'Could not close month' });
  }
});

// GET /api/admin/closed-months — list every month that has been closed,
// newest first. Used by the Dashboard "previous months" dropdown /
// archive view.
router.get('/closed-months', async (_req, res) => {
  try {
    const rows = await closeMonthService.listClosedMonths();
    res.json(rows);
  } catch (err) {
    console.error('[closed-months] list failed:', err);
    res.status(500).json({ error: 'Could not list closed months' });
  }
});

// GET /api/admin/closed-months/:month — full perMember breakdown for a
// single closed month (the data the live summary endpoint no longer
// carries once the underlying docs are dropped).
router.get('/closed-months/:month', async (req, res) => {
  try {
    const row = await closeMonthService.getClosedMonth(req.params.month);
    if (!row) return res.status(404).json({ error: 'no closed month found' });
    res.json(row);
  } catch (err) {
    console.error('[closed-months/:month] failed:', err);
    res.status(500).json({ error: 'Could not load closed month' });
  }
});

// POST /api/admin/auto-fill-meals — manually trigger the 10pm auto-fill
// for today (or a specific ?date=YYYY-MM-DD). Idempotent: any member
// who already has an entry for that day is left alone.
router.post('/auto-fill-meals', async (req, res) => {
  try {
    const dateStr = typeof req.query.date === 'string' ? req.query.date : null;
    const target = dateStr ? new Date(dateStr) : new Date();
    const result = await autoFillMealsService.autoFillMissingMeals(target);
    res.json(result);
  } catch (err) {
    console.error('[auto-fill-meals] failed:', err);
    res.status(500).json({ error: 'Could not auto-fill meals' });
  }
});

module.exports = router;