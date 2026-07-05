// Audit row for an admin-initiated correction to an approved entry.
// One row per *field* changed — so a single "Edit meal" that flips
// breakfast 1→2 AND adds a skipReason creates two EntryEdit docs,
// which is what we want for a clean diff history.
//
// We deliberately don't keep a snapshot of the entry itself: the
// underlying MealEntry / Expense / Deposit row always holds the
// current state, and EntryEdit rows are append-only and immutable.
const mongoose = require('mongoose');

const EntryEditSchema = new mongoose.Schema(
  {
    // 'meal' | 'expense' | 'deposit' — discriminator for the parent doc
    entryType: {
      type: String,
      enum: ['meal', 'expense', 'deposit'],
      required: true,
      index: true
    },
    // _id of the MealEntry / Expense / Deposit that was edited
    entryId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true
    },
    // Which field changed — e.g. 'breakfast', 'amount', 'note'.
    // For boolean toggles (skipped true→false) we still record the
    // field name; the value column tells you which way.
    field: { type: String, required: true },
    // Stored as strings so a single schema handles Number / Boolean /
    // String. The route layer is responsible for formatting them.
    oldValue: { type: String, default: '' },
    newValue: { type: String, default: '' },
    // The admin's free-text justification. Required at the route layer;
    // we still default to '' so old code paths that omit it don't crash.
    reason: { type: String, default: '' },
    // Which admin performed the edit. Useful for "edited by X" labels.
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: { createdAt: 'editedAt', updatedAt: false } }
);

// Most common lookup: "all edits for this meal, newest first"
EntryEditSchema.index({ entryType: 1, entryId: 1, editedAt: -1 });

module.exports = mongoose.model('EntryEdit', EntryEditSchema);
