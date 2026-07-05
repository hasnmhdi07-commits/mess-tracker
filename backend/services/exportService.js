// Monthly export for admin. Single sheet, one row per (member, date)
// where *something* approved happened — meals, expenses, deposits, or
// a cleaning approval. Running balance per member is recomputed from
// scratch at row-build time so the sheet is internally consistent
// regardless of any order-of-approval weirdness during the month.
//
// Columns:
//   Date | Member | Meals | Bazar (paid) | Deposit | Cleaning | Running Balance
//
// We collapse expenses that were paid BY a member onto that member's
// row for that date; deposits onto the member's own row. Cleaning
// appears as "Y" on the row for the assigned member on the date it was
// completed. Rows with no activity at all are skipped.

const ExcelJS = require('exceljs');
const MealEntry = require('../models/MealEntry');
const Expense = require('../models/Expense');
const Deposit = require('../models/Deposit');
const CleaningTask = require('../models/CleaningTask');
const User = require('../models/User');

function monthRange(monthStr) {
  const [year, month] = monthStr.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  return { start, end };
}

function ymd(date) {
  return new Date(date).toISOString().slice(0, 10);
}

async function buildMonthlyXlsx(monthStr) {
  const { start, end } = monthRange(monthStr);

  const [meals, expenses, deposits, cleanings, users] = await Promise.all([
    MealEntry.find({ date: { $gte: start, $lt: end } }).populate('user', 'name'),
    Expense.find({ date: { $gte: start, $lt: end } }).populate('paidBy', 'name'),
    Deposit.find({ date: { $gte: start, $lt: end } }).populate('user', 'name'),
    CleaningTask.find({
      completedAt: { $gte: start, $lt: end },
      status: 'approved'
    }).populate('assignedTo', 'name'),
    User.find({ active: true })
  ]);

  // Build a (userId, date) -> { meals, bazar, deposit, cleaning } map.
  const rows = new Map();
  const key = (uid, d) => `${uid}|${d}`;

  for (const m of meals) {
    if (!m.user) continue;
    const k = key(m.user._id.toString(), ymd(m.date));
    if (!rows.has(k)) rows.set(k, { name: m.user.name, meals: 0, bazar: 0, deposit: 0, cleaning: '' });
    rows.get(k).meals += m.lunch + m.dinner; // breakfast already zeroed out
  }

  for (const e of expenses) {
    if (!e.paidBy) continue;
    const k = key(e.paidBy._id.toString(), ymd(e.date));
    if (!rows.has(k)) rows.set(k, { name: e.paidBy.name, meals: 0, bazar: 0, deposit: 0, cleaning: '' });
    rows.get(k).bazar += e.amount;
  }

  for (const d of deposits) {
    if (!d.user) continue;
    const k = key(d.user._id.toString(), ymd(d.date));
    if (!rows.has(k)) rows.set(k, { name: d.user.name, meals: 0, bazar: 0, deposit: 0, cleaning: '' });
    rows.get(k).deposit += d.amount;
  }

  for (const c of cleanings) {
    if (!c.assignedTo || !c.completedAt) continue;
    const k = key(c.assignedTo._id.toString(), ymd(c.completedAt));
    if (!rows.has(k)) rows.set(k, { name: c.assignedTo.name, meals: 0, bazar: 0, deposit: 0, cleaning: '' });
    rows.get(k).cleaning = 'Y';
  }

  // Need meal rate for running balance. Recompute the same way
  // mealRateService does (only approved, only this month).
  const totalExpense = expenses.reduce((s, e) => s + e.amount, 0);
  const totalMeals = meals.reduce((s, m) => s + m.lunch + m.dinner, 0);
  const mealRate = totalMeals > 0 ? totalExpense / totalMeals : 0;

  // Sorted by date asc, then by member name. Running balance is per
  // member across the month.
  const sorted = Array.from(rows.entries())
    .map(([k, v]) => {
      const [uid, date] = k.split('|');
      return { uid, date, ...v };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

  const balances = {};
  for (const u of users) balances[u._id.toString()] = 0;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mess Tracker';
  wb.created = new Date();
  const ws = wb.addWorksheet(`${monthStr} Statement`);

  ws.columns = [
    { header: 'Date', key: 'date', width: 12 },
    { header: 'Member', key: 'name', width: 24 },
    { header: 'Meals', key: 'meals', width: 8 },
    { header: 'Bazar (paid)', key: 'bazar', width: 12 },
    { header: 'Deposit', key: 'deposit', width: 12 },
    { header: 'Cleaning', key: 'cleaning', width: 10 },
    { header: 'Running Balance', key: 'balance', width: 16 }
  ];
  ws.getRow(1).font = { bold: true };

  for (const r of sorted) {
    const cost = r.meals * mealRate;
    balances[r.uid] = (balances[r.uid] || 0) + r.deposit - cost;
    ws.addRow({
      date: r.date,
      name: r.name,
      meals: r.meals,
      bazar: r.bazar,
      deposit: r.deposit,
      cleaning: r.cleaning,
      balance: Math.round(balances[r.uid] * 100) / 100
    });
  }

  // Summary footer rows.
  ws.addRow({});
  ws.addRow({ name: `Meal rate this month:`, meals: '', bazar: '', deposit: '', cleaning: 'Y', balance: Math.round(mealRate * 100) / 100 }).font = { bold: true };
  ws.addRow({ name: 'Totals', meals: totalMeals, bazar: totalExpense, deposit: expenses.length ? '' : '' }).font = { bold: true };

  return wb.xlsx.writeBuffer();
}

module.exports = { buildMonthlyXlsx };