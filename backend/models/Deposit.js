const mongoose = require('mongoose');

const DepositSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: Date, required: true },
    amount: { type: Number, required: true, min: 0 },
    note: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Deposit', DepositSchema);
