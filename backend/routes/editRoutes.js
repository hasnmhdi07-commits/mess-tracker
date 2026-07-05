// Entry correction endpoints. Mounted at /api/admin/edits in app.js
// (the prefix is historical — the route itself is now open to any
// signed-in user, not just admins).
//
// PATCH endpoints are intentionally split per entry type so the
// validation surface stays narrow (e.g. amount must be a non-negative
// number for expenses/deposits, but meals don't have an amount at
// all). The shared diff/audit logic lives in editService.
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const editService = require('../services/editService');

const router = express.Router();
router.use(requireAuth);

// Helper: turn service errors into HTTP responses without each route
// having to repeat the same try/catch shape.
function sendServiceError(res, err) {
  const status = err.status || 500;
  if (status >= 500) console.error('[edits] failed:', err);
  res.status(status).json({ error: err.message || 'Edit failed' });
}

// ─── Meals ───────────────────────────────────────────────────────
// PATCH /api/admin/edits/meal/:id
// Body: { lunch?, dinner?, skipped?, skipReason?, reason }
router.patch('/meal/:id', async (req, res) => {
  try {
    const { reason, ...patch } = req.body || {};
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'reason is required' });
    }
    // Drop `breakfast` from any caller still sending it — the system
    // only tracks lunch + dinner. Doing this at the route boundary
    // keeps the diff/audit logic clean.
    delete patch.breakfast;

    // Meal fields are bounded (0..3) — the schema enforces it but
    // a clearer error helps the caller correct it.
    for (const f of ['lunch', 'dinner']) {
      if (f in patch) {
        const n = Number(patch[f]);
        if (!Number.isFinite(n) || n < 0 || n > 3) {
          return res.status(400).json({ error: `${f} must be between 0 and 3` });
        }
        patch[f] = n;
      }
    }
    if ('skipped' in patch) patch.skipped = Boolean(patch.skipped);

    const result = await editService.editMealEntry({
      entryId: req.params.id,
      patch,
      reason: String(reason).trim(),
      adminUser: req.user
    });
    res.json(result);
  } catch (err) {
    sendServiceError(res, err);
  }
});

// ─── Expenses ────────────────────────────────────────────────────
// PATCH /api/admin/edits/expense/:id
// Body: { amount?, note?, reason }
router.patch('/expense/:id', async (req, res) => {
  try {
    const { reason, ...patch } = req.body || {};
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'reason is required' });
    }
    if ('amount' in patch) {
      const n = Number(patch.amount);
      if (!Number.isFinite(n) || n < 0) {
        return res.status(400).json({ error: 'amount must be a non-negative number' });
      }
      patch.amount = n;
    }
    if ('note' in patch) patch.note = String(patch.note);

    const result = await editService.editExpense({
      entryId: req.params.id,
      patch,
      reason: String(reason).trim(),
      adminUser: req.user
    });
    res.json(result);
  } catch (err) {
    sendServiceError(res, err);
  }
});

// ─── Deposits ────────────────────────────────────────────────────
// PATCH /api/admin/edits/deposit/:id
// Body: { amount?, note?, reason }
router.patch('/deposit/:id', async (req, res) => {
  try {
    const { reason, ...patch } = req.body || {};
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'reason is required' });
    }
    if ('amount' in patch) {
      const n = Number(patch.amount);
      if (!Number.isFinite(n) || n < 0) {
        return res.status(400).json({ error: 'amount must be a non-negative number' });
      }
      patch.amount = n;
    }
    if ('note' in patch) patch.note = String(patch.note);

    const result = await editService.editDeposit({
      entryId: req.params.id,
      patch,
      reason: String(reason).trim(),
      adminUser: req.user
    });
    res.json(result);
  } catch (err) {
    sendServiceError(res, err);
  }
});

// ─── History ─────────────────────────────────────────────────────
// GET /api/admin/edits/:type/:id — newest first, populated with
// the editing admin's name. Used by the corrections page to show a
// "what changed and when" diff below each edited entry.
router.get('/:type/:id', async (req, res) => {
  try {
    const rows = await editService.listEditsForEntry(req.params.type, req.params.id);
    res.json(rows);
  } catch (err) {
    sendServiceError(res, err);
  }
});

module.exports = router;
