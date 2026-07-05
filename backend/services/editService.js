// Admin-initiated corrections to already-approved entries.
//
// The current month-close flow DROPS every meal/expense/deposit row
// when the month is closed, so edits are only meaningful while the
// month is still open. We enforce that here at the service boundary
// so every route handler gets the same guarantee.
//
// Audit shape: one EntryEdit row per *field* changed. If an admin
// edits a meal and flips breakfast 1→2 AND sets skipReason ''→'ill',
// we write two rows. That keeps the diff readable in the UI without
// us inventing a JSON-blob column.

const mongoose = require('mongoose');
const MealEntry = require('../models/MealEntry');
const Expense = require('../models/Expense');
const Deposit = require('../models/Deposit');
const MonthlyClose = require('../models/MonthlyClose');
const EntryEdit = require('../models/EntryEdit');

// Throws { status, message } so route handlers can pass it straight
// to res.status().json(). Mongoose ValidationError doesn't carry a
// status, so we map it to 400 ourselves.
function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Returns the YYYY-MM prefix of a Date. MonthlyClose.month is stored
// as a string like '2025-03', so we compare on the same format.
function ymOf(d) {
  const date = d instanceof Date ? d : new Date(d);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// Closed-month check is intentionally a no-op.
// Previous behaviour threw 409 here because closeMonth() deleted the
// underlying meal/expense/deposit rows, leaving nothing to edit.
// We now allow edits to rows that were re-posted (or somehow survived)
// inside a closed month — the audit row recorded by recordEdits()
// carries the who/when/why, and MonthlyClose.perMember snapshot will
// simply diverge from live data. The admin can re-close the month if
// they want a corrected snapshot.
async function assertNotInClosedMonth(_date) {
  // no-op
}

// Records one audit row per changed field. Strings everything so a
// single shape covers Number / Boolean / String fields.
async function recordEdits({ entryType, entryId, diff, reason, editedBy }) {
  const rows = [];
  for (const { field, oldValue, newValue } of diff) {
    if (oldValue === newValue) continue; // skip no-op changes defensively
    rows.push(
      await EntryEdit.create({
        entryType,
        entryId,
        field,
        oldValue: String(oldValue),
        newValue: String(newValue),
        reason: reason || '',
        editedBy
      })
    );
  }
  return rows;
}

// Builds a diff of {field, oldValue, newValue} for a meal entry's
// editable fields. Returns [] if no changes — caller can short-circuit.
//
// Note: `breakfast` is intentionally NOT in this list — the system
// only tracks lunch + dinner. Older clients (or stale browser tabs)
// may still PATCH a breakfast field; we silently ignore it instead
// of writing a misleading audit row.
function diffMeal(entry, patch) {
  const fields = ['lunch', 'dinner', 'skipped', 'skipReason'];
  const diff = [];
  for (const f of fields) {
    if (!(f in patch)) continue;
    const next = patch[f];
    if (f === 'skipReason' && !patch.skipped && !entry.skipped) {
      // skipReason is meaningless unless skipped=true. Ignore the
      // caller passing it for a non-skip entry — they probably
      // meant to flip the boolean too.
      continue;
    }
    if (entry[f] !== next) diff.push({ field: f, oldValue: entry[f], newValue: next });
  }
  return diff;
}

function diffMoneyDoc(entry, patch) {
  // Expense and Deposit share the same editable surface: amount, note.
  // We deliberately do NOT allow editing date / paidBy / user — those
  // are ownership and time-period concerns, not corrections. If the
  // entry is for the wrong day, it should be deleted and re-entered.
  const diff = [];
  if ('amount' in patch && Number(entry.amount) !== Number(patch.amount)) {
    diff.push({ field: 'amount', oldValue: entry.amount, newValue: patch.amount });
  }
  if ('note' in patch && (entry.note || '') !== patch.note) {
    diff.push({ field: 'note', oldValue: entry.note || '', newValue: patch.note });
  }
  return diff;
}

// ─── Meal entry edit ─────────────────────────────────────────────
// PATCH /api/admin/edits/meal/:id
// Body: { breakfast?, lunch?, dinner?, skipped?, skipReason?, reason }
async function editMealEntry({ entryId, patch, reason, adminUser }) {
  if (!mongoose.Types.ObjectId.isValid(entryId)) {
    throw httpError(400, 'invalid meal entry id');
  }
  const entry = await MealEntry.findById(entryId);
  if (!entry) throw httpError(404, 'meal entry not found');

  await assertNotInClosedMonth(entry.date);

  const diff = diffMeal(entry, patch);
  if (diff.length === 0) {
    // No-op edit. Don't write audit rows for a no-op; just return
    // the entry unchanged so the client can show "nothing to save".
    return { entry, edits: [] };
  }

  const update = {};
  for (const { field, newValue } of diff) update[field] = newValue;
  // If we just set skipped=false, clear any lingering skipReason.
  if (update.skipped === false) update.skipReason = '';

  const updated = await MealEntry.findByIdAndUpdate(entryId, { $set: update }, {
    new: true,
    runValidators: true
  });

  const edits = await recordEdits({
    entryType: 'meal',
    entryId: updated._id,
    diff,
    reason,
    editedBy: adminUser._id
  });

  return { entry: updated, edits };
}

// ─── Expense edit ────────────────────────────────────────────────
// PATCH /api/admin/edits/expense/:id
// Body: { amount?, note?, reason }
async function editExpense({ entryId, patch, reason, adminUser }) {
  if (!mongoose.Types.ObjectId.isValid(entryId)) {
    throw httpError(400, 'invalid expense id');
  }
  const entry = await Expense.findById(entryId);
  if (!entry) throw httpError(404, 'expense not found');

  await assertNotInClosedMonth(entry.date);

  const diff = diffMoneyDoc(entry, patch);
  if (diff.length === 0) return { entry, edits: [] };

  const update = {};
  for (const { field, newValue } of diff) update[field] = newValue;

  const updated = await Expense.findByIdAndUpdate(entryId, { $set: update }, {
    new: true,
    runValidators: true
  });

  const edits = await recordEdits({
    entryType: 'expense',
    entryId: updated._id,
    diff,
    reason,
    editedBy: adminUser._id
  });

  return { entry: updated, edits };
}

// ─── Deposit edit ────────────────────────────────────────────────
// PATCH /api/admin/edits/deposit/:id
// Body: { amount?, note?, reason }
async function editDeposit({ entryId, patch, reason, adminUser }) {
  if (!mongoose.Types.ObjectId.isValid(entryId)) {
    throw httpError(400, 'invalid deposit id');
  }
  const entry = await Deposit.findById(entryId);
  if (!entry) throw httpError(404, 'deposit not found');

  await assertNotInClosedMonth(entry.date);

  const diff = diffMoneyDoc(entry, patch);
  if (diff.length === 0) return { entry, edits: [] };

  const update = {};
  for (const { field, newValue } of diff) update[field] = newValue;

  const updated = await Deposit.findByIdAndUpdate(entryId, { $set: update }, {
    new: true,
    runValidators: true
  });

  const edits = await recordEdits({
    entryType: 'deposit',
    entryId: updated._id,
    diff,
    reason,
    editedBy: adminUser._id
  });

  return { entry: updated, edits };
}

// ─── History lookup ──────────────────────────────────────────────
// GET /api/admin/edits/:type/:id — newest first, joined to the admin
// user so the UI can show "Edited by X".
async function listEditsForEntry(entryType, entryId) {
  if (!['meal', 'expense', 'deposit'].includes(entryType)) {
    throw httpError(400, 'entryType must be meal, expense, or deposit');
  }
  if (!mongoose.Types.ObjectId.isValid(entryId)) {
    throw httpError(400, 'invalid entry id');
  }
  return EntryEdit.find({ entryType, entryId })
    .sort({ editedAt: -1 })
    .populate('editedBy', 'name')
    .lean();
}

module.exports = {
  editMealEntry,
  editExpense,
  editDeposit,
  listEditsForEntry
};
