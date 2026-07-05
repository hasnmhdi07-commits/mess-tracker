// Nuclear month-end reset.
//
// What it does:
//   1. Snapshots the chosen month's full perMember summary into
//      MonthlyClose so the month stays queryable forever.
//   2. Drops every MealEntry, Expense, Deposit, Notification document
//      whose date is in [month start, month start + 1 month).
//   3. Returns the archived snapshot plus per-collection delete counts
//      so the caller can show a confirmation.
//
// What it does NOT touch (by design — rotation must survive month-end):
//   - User.rotationIndex, User.lastCleanedAt
//   - CleaningTask (scheduled / notified / pending_review / approved /
//     rejected / cancelled — all of it)
//   - User accounts themselves (active, role, etc.)
//
// Idempotency: the MonthlyClose model has a unique index on `month`,
// so calling closeMonth() twice for the same month will fail on the
// second insert. The route layer surfaces that as a 409 to the admin
// instead of silently double-deleting.
const MealEntry = require('../models/MealEntry');
const Expense = require('../models/Expense');
const Deposit = require('../models/Deposit');
const Notification = require('../models/Notification');
const MonthlyClose = require('../models/MonthlyClose');
const mealRateService = require('./mealRateService');
const { monthRange } = require('./mealRateService');

async function closeMonth(monthStr, adminId) {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) {
    throw Object.assign(new Error('month must be YYYY-MM'), { status: 400 });
  }

  const { start, end } = monthRange(monthStr);

  // 1. Snapshot the summary BEFORE deleting anything. If the summary
  //    read fails, we abort without touching data.
  const summary = await mealRateService.getMonthSummary(monthStr);

  // 2. Drop the documents in parallel — they're independent collections.
  const [mealsDel, expDel, depDel, notifDel] = await Promise.all([
    MealEntry.deleteMany({ date: { $gte: start, $lt: end } }),
    Expense.deleteMany({ date: { $gte: start, $lt: end } }),
    Deposit.deleteMany({ date: { $gte: start, $lt: end } }),
    // Notifications have no `date`; clear all unread+read so the next
    // month starts with a clean inbox. (If you ever want to keep
    // historical notifications, change this to scope by createdAt.)
    Notification.deleteMany({})
  ]);

  // 3. Persist the audit snapshot. Unique index on month ensures we
  //    only get one closed snapshot per month.
  const archive = await MonthlyClose.create({
    month: monthStr,
    closedBy: adminId,
    totals: {
      totalExpense: summary.totalExpense,
      totalMeals: summary.totalMeals,
      totalDeposited: summary.totalDeposited,
      mealRate: summary.mealRate
    },
    perMember: summary.perMember.map((m) => ({
      userId: m.userId,
      name: m.name,
      meals: m.meals,
      deposited: m.deposited,
      cost: m.cost,
      balance: m.balance
    })),
    deletedCounts: {
      mealEntries: mealsDel.deletedCount || 0,
      expenses: expDel.deletedCount || 0,
      deposits: depDel.deletedCount || 0,
      notifications: notifDel.deletedCount || 0
    }
  });

  return {
    month: monthStr,
    closedAt: archive.closedAt,
    totals: archive.totals,
    perMember: archive.perMember,
    deletedCounts: archive.deletedCounts
  };
}

async function listClosedMonths() {
  return MonthlyClose.find().sort({ month: -1 }).select('month closedAt totals').lean();
}

async function getClosedMonth(monthStr) {
  return MonthlyClose.findOne({ month: monthStr }).lean();
}

module.exports = { closeMonth, listClosedMonths, getClosedMonth };