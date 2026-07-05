const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },

    // Email + phone + password are optional now. Admin can add a
    // member with just a name (no login). When a member is added
    // without these, the /users POST fills in synthetic values so the
    // unique-index on email doesn't collide.
    email: { type: String, required: false, unique: true, sparse: true, lowercase: true, trim: true },
    phone: { type: String, required: false, trim: true, default: '' },
    passwordHash: { type: String, required: false, default: '' },

    // 'admin' can add/remove members and accept/reject cleaning
    // confirmations. 'member' can only submit their own
    // meals/expenses and mark their own cleaning task done.
    role: { type: String, enum: ['admin', 'member'], default: 'member' },

    // Soft-delete flag. We NEVER hard-delete a user, because their
    // MealEntry/Expense/CleaningTask history must survive for past
    // months' balance calculations to stay correct.
    active: { type: Boolean, default: true },

    joinedAt: { type: Date, default: Date.now },
    leftAt: { type: Date, default: null },

    // Position in the cleaning rotation order. Recomputed whenever
    // a member is added or deactivated — see cleaningRotationService.
    rotationIndex: { type: Number, default: null },

    // Denormalized pointer to the member's most recent CleaningTask,
    // so the dashboard can show "last cleaned: 4 days ago" without
    // a separate query on every page load.
    lastCleanedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

userSchema.methods.comparePassword = function (plainText) {
  if (!this.passwordHash) return false;
  return bcrypt.compare(plainText, this.passwordHash);
};

module.exports = mongoose.model('User', userSchema);
