const mongoose = require('mongoose');

const cleaningTaskSchema = new mongoose.Schema(
  {
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    scheduledDate: { type: Date, required: true },

    // scheduled     -> waiting for scheduledDate to arrive
    // notified      -> alert has been sent to assignedTo
    // pending_review -> member marked done, waiting on admin
    // approved      -> admin accepted, task closed, next turn generated
    // rejected      -> admin rejected, re-notify the same member
    status: {
      type: String,
      enum: ['scheduled', 'notified', 'pending_review', 'approved', 'rejected'],
      default: 'scheduled'
    },

    completedAt: { type: Date, default: null }, // when member marked done
    reviewedAt: { type: Date, default: null }, // when admin acted
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectionNote: { type: String, trim: true, default: '' },

    // How many times this exact task has been rejected and redone —
    // useful for spotting a recurring problem with one member/task.
    rejectionCount: { type: Number, default: 0 },

    // Reminder dispatch bookkeeping. We don't send on every cron tick
    // — we throttle to one send per REMINDER_GAP_HOURS, so even if the
    // cron ticks more often than that we never spam anyone. lastReminderAt
    // is the anchor; remindersSent is purely for the admin outbox.
    lastReminderAt: { type: Date, default: null },
    remindersSent: { type: Number, default: 0 },

    // Snapshot of contact info at the time of the first reminder. If the
    // member later updates their phone/email, in-flight reminders for
    // this task still go to the address that was current when the task
    // was scheduled. (Avoids the "reminder went to the wrong number
    // because they edited their profile mid-turn" surprise.)
    remindedPhone: { type: String, default: null },
    remindedEmail: { type: String, default: null }
  },
  { timestamps: true }
);

cleaningTaskSchema.index({ assignedTo: 1, scheduledDate: -1 });
cleaningTaskSchema.index({ status: 1, scheduledDate: 1 });

module.exports = mongoose.model('CleaningTask', cleaningTaskSchema);
