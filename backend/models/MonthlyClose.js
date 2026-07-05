// Audit snapshot taken at month-end when admin hits the reset button.
// Stores the full perMember balance breakdown plus system-wide totals
// so the closed month remains queryable even after the underlying
// MealEntry / Expense / Deposit documents are dropped.
//
// Cleaning data (CleaningTask, User.rotationIndex, User.lastCleanedAt)
// is intentionally NOT touched by closeMonth() — the rotation is a
// continuous 10-day cycle that crosses month boundaries.
const mongoose = require('mongoose');

const monthlyCloseSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    closedAt: { type: Date, default: Date.now },
    // System totals at the moment of close.
    totals: {
      totalExpense: { type: Number, default: 0 },
      totalMeals: { type: Number, default: 0 },
      totalDeposited: { type: Number, default: 0 },
      mealRate: { type: Number, default: 0 }
    },
    perMember: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        name: { type: String },
        meals: { type: Number, default: 0 },
        deposited: { type: Number, default: 0 },
        cost: { type: Number, default: 0 },
        balance: { type: Number, default: 0 }
      }
    ],
    // Counts of what was actually dropped — for the admin-facing
    // confirmation message and for future debugging.
    deletedCounts: {
      mealEntries: { type: Number, default: 0 },
      expenses: { type: Number, default: 0 },
      deposits: { type: Number, default: 0 },
      notifications: { type: Number, default: 0 }
    }
  },
  { timestamps: true }
);

monthlyCloseSchema.index({ month: 1 }, { unique: true });

module.exports = mongoose.model('MonthlyClose', monthlyCloseSchema);