const mongoose = require('mongoose');

const MealEntrySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: Date, required: true },
    breakfast: { type: Number, default: 0, min: 0, max: 3 },
    lunch: { type: Number, default: 0, min: 0, max: 3 },
    dinner: { type: Number, default: 0, min: 0, max: 3 },
    skipped: { type: Boolean, default: false },
    skipReason: { type: String, default: '' }
  },
  { timestamps: true }
);

MealEntrySchema.index({ user: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('MealEntry', MealEntrySchema);
