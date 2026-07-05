const MealEntry = require('../models/MealEntry');
const Expense = require('../models/Expense');
const Deposit = require('../models/Deposit');
const User = require('../models/User');

function monthRange(monthStr) {
  // monthStr: '2026-07'
  const [year, month] = monthStr.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  return { start, end };
}

// All submitted documents count immediately; nothing is held back for
// admin approval anymore.
//
// Note: perMember is seeded from the *active user list*, not just from
// whoever happens to have a meal entry or deposit this month. Without
// that seed step, a member who just joined and hasn't logged anything
// yet — or one who's been away and has zero meals but did deposit money
// — would silently vanish from the balance table instead of showing a
// correct zero/partial row.
async function getMonthSummary(monthStr) {
  const { start, end } = monthRange(monthStr);

  const [mealEntries, expenses, deposits, activeUsers] = await Promise.all([
    MealEntry.find({ date: { $gte: start, $lt: end } }),
    Expense.find({ date: { $gte: start, $lt: end } }),
    Deposit.find({ date: { $gte: start, $lt: end } }),
    User.find({ active: true, role: 'member' })
  ]);

  const totalExpense = expenses.reduce((sum, e) => sum + e.amount, 0);
  const totalMeals = mealEntries.reduce((sum, m) => sum + m.breakfast + m.lunch + m.dinner, 0);
  const mealRate = totalMeals > 0 ? totalExpense / totalMeals : 0;
  const totalDeposited = deposits.reduce((sum, d) => sum + d.amount, 0);

  const perMember = {};
  for (const user of activeUsers) {
    perMember[user._id.toString()] = {
      userId: user._id.toString(),
      name: user.name,
      meals: 0,
      deposited: 0,
      cost: 0,
      balance: 0
    };
  }
  for (const entry of mealEntries) {
    const uid = entry.user.toString();
    if (perMember[uid]) perMember[uid].meals += entry.breakfast + entry.lunch + entry.dinner;
  }
  for (const dep of deposits) {
    const uid = dep.user.toString();
    if (perMember[uid]) perMember[uid].deposited += dep.amount;
  }
  for (const uid of Object.keys(perMember)) {
    const m = perMember[uid];
    m.cost = Math.round(m.meals * mealRate * 100) / 100;
    m.balance = Math.round((m.deposited - m.cost) * 100) / 100; // positive = owed back, negative = owes money
  }

  return {
    month: monthStr,
    totalExpense,
    totalMeals,
    mealRate: Math.round(mealRate * 100) / 100,
    totalDeposited,
    perMember: Object.values(perMember)
  };
}

// Per-day meal breakdown for the current mess month. Used by the
// Dashboard "This month — meals per member" section.
//
// We intentionally scope to the month the user is currently viewing
// instead of a rolling 7-day window. The mess resets at the end of
// every month (admin "Close & reset"), so prior-month meals are
// archived and shouldn't bleed into the live dashboard.
//
// Pass `monthStr` as 'YYYY-MM'. Defaults to the current UTC month.
//
// Returns a sparse matrix: one entry per date in [monthStart, today]
// (or [monthStart, monthEnd] if monthStr is in the past), even on
// days with zero meals (so the client can render a stable table
// with no gaps).
async function getRecentMealDetails(days = 7, monthStr) {
  // If caller passes a month, scope to that month. Otherwise fall
  // back to the legacy rolling-N-days behaviour for safety (and so
  // any other caller of this helper doesn't suddenly break).
  let start, endExclusive;
  if (monthStr && /^\d{4}-\d{2}$/.test(monthStr)) {
    const r = monthRange(monthStr);
    start = r.start;
    endExclusive = r.end;
  } else {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    start = new Date(today);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    endExclusive = new Date(today);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  }

  const [entries, users] = await Promise.all([
    MealEntry.find({
      date: { $gte: start, $lt: endExclusive }
    }).populate('user', 'name'),
    User.find({ active: true, role: 'member' }, 'name')
  ]);

  const memberList = users.map((u) => ({ id: u._id.toString(), name: u.name }));
  const memberIndex = new Map(memberList.map((m) => [m.id, m.name]));

  // Initialize every date in the window so missing days still appear.
  const dateKeys = [];
  for (let d = new Date(start); d < endExclusive; d.setUTCDate(d.getUTCDate() + 1)) {
    dateKeys.push(d.toISOString().slice(0, 10));
  }

  const perDay = {};
  for (const k of dateKeys) {
    perDay[k] = {};
    for (const m of memberList) perDay[k][m.id] = 0;
  }

  for (const e of entries) {
    if (!e.user) continue;
    const k = new Date(e.date).toISOString().slice(0, 10);
    if (!perDay[k]) continue;
    const uid = e.user._id.toString();
    if (memberIndex.has(uid)) {
      perDay[k][uid] += e.lunch + e.dinner; // breakfast already zeroed out
    }
  }

  const rows = dateKeys.map((date) => ({
    date,
    meals: perDay[date]
  }));

  const totalByMember = {};
  for (const m of memberList) totalByMember[m.id] = 0;
  for (const r of rows) {
    for (const uid of Object.keys(r.meals)) {
      totalByMember[uid] = (totalByMember[uid] || 0) + r.meals[uid];
    }
  }

  return { days: rows, members: memberList, totalByMember };
}

module.exports = { getMonthSummary, getRecentMealDetails, monthRange };
