const mongoose = require('mongoose');

const ExpenseSchema = new mongoose.Schema(
  {
    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: Date, required: true },
    amount: { type: Number, required: true, min: 0 },
    note: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Expense', ExpenseSchema);
