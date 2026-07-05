// Sends "it's your turn to clean the toilet" reminders to members who
// haven't had a CleaningTask approved yet, throttled to one email+SMS
// pair every REMINDER_GAP_HOURS, only between 08:00 and 22:00 local.
//
// Stop condition (intentional): reminders only stop when admin approves
// the task. Marking it as done does NOT stop them — the whole point of
// the loop is to keep nagging until admin has actually verified it,
// because the member saying "I did it" with no eyes on it is exactly
// the failure mode this is built to prevent.

const CleaningTask = require('../models/CleaningTask');
const User = require('../models/User');
const { notify } = require('./notifications');

const REMINDER_HOURS = [8, 12, 16, 20]; // 4 sends/day, daylight only
const REMINDER_GAP_HOURS = 4;

function inReminderWindow(date) {
  const h = date.getHours();
  return REMINDER_HOURS.includes(h);
}

function shouldSend(lastReminderAt) {
  if (!lastReminderAt) return true;
  const ageHours = (Date.now() - new Date(lastReminderAt).getTime()) / 36e5;
  return ageHours >= REMINDER_GAP_HOURS;
}

async function sendCleaningReminders(now = new Date()) {
  if (!inReminderWindow(now)) return { sent: 0, skipped: 'outside-window' };

  const tasks = await CleaningTask.find({
    status: { $in: ['scheduled', 'notified', 'pending_review', 'rejected'] }
  }).populate('assignedTo', 'name email phone');

  let count = 0;
  for (const task of tasks) {
    if (!shouldSend(task.lastReminderAt)) continue;

    const member = task.assignedTo;
    if (!member) continue;

    // First-send snapshot: future edits to the user's profile won't
    // re-route in-flight reminders for this task.
    if (!task.remindedEmail) task.remindedEmail = member.email;
    if (!task.remindedPhone) task.remindedPhone = member.phone;

    const subject = `Cleaning reminder — ${task.scheduledDate.toDateString()}`;
    const friendlyName = member.name || 'there';
    const smsBody = `Hi ${friendlyName}, this is your cleaning turn (${task.scheduledDate.toDateString()}). Please confirm once done. - Mess Tracker`;
    const emailBody = `Hi ${friendlyName},\n\nThis is a reminder that today (${task.scheduledDate.toDateString()}) is your turn on the toilet-cleaning rotation.\n\nPlease log in to Mess Tracker and mark it done once finished. Reminders will keep arriving every 4 hours between 8am and 10pm until an admin approves.\n\nThanks,\nMess Tracker`;

    await notify({
      email: task.remindedEmail,
      phone: task.remindedPhone,
      subject,
      smsBody,
      emailBody
    });

    task.lastReminderAt = now;
    task.remindersSent = (task.remindersSent || 0) + 1;
    await task.save();
    count += 1;
  }

  return { sent: count };
}

module.exports = { sendCleaningReminders, REMINDER_HOURS, REMINDER_GAP_HOURS };