// Single entry point for outbound email + SMS. Every cron job, every
// service, every digest action funnels through here so swapping the
// stub SMS provider for a real one (Twilio / SSL Wireless / BulkSMS BD)
// is a one-file change.
//
// Both transports log to backend/logs/<channel>.log AND return the
// dispatch record so call sites can surface the result (e.g. the admin
// Outbox page can read these log files to show what was sent and when).

const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

const LOG_DIR = path.join(__dirname, '..', 'logs');
const EMAIL_LOG = path.join(LOG_DIR, 'email.log');
const SMS_LOG = path.join(LOG_DIR, 'sms.log');

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
}

function appendLog(file, entry) {
  ensureLogDir();
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
}

// Gmail SMTP transport, built lazily so the app boots even if SMTP env
// vars are missing (we'll just log a warning and return false on send).
let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
  return transporter;
}

async function sendEmail({ to, subject, body }) {
  const entry = { channel: 'email', to, subject, body, status: 'pending' };
  try {
    const t = getTransporter();
    if (!t) {
      entry.status = 'skipped-no-config';
    } else {
      await t.sendMail({
        from: process.env.MAIL_FROM || process.env.SMTP_USER,
        to,
        subject,
        text: body
      });
      entry.status = 'sent';
    }
  } catch (err) {
    entry.status = 'failed';
    entry.error = err.message;
  }
  appendLog(EMAIL_LOG, entry);
  return entry;
}

// SMS stub. Writes to log file with a clear [STUB] marker so it's
// obvious in the log this didn't actually leave the machine. When you
// wire a real provider, the public API (sendSms) stays exactly the same.
async function sendSms({ to, body }) {
  const entry = {
    channel: 'sms',
    provider: process.env.SMS_PROVIDER || 'stub',
    to,
    body,
    status: process.env.SMS_PROVIDER === 'stub' ? 'stub-logged' : 'pending'
  };
  try {
    if (process.env.SMS_PROVIDER === 'stub' || !process.env.SMS_PROVIDER) {
      // No external call. Just record.
    } else {
      // Placeholder branch for a future real provider.
      // The intent is: keep this function as the only seam, don't let
      // call sites know which provider is active.
      entry.status = 'skipped-unknown-provider';
    }
  } catch (err) {
    entry.status = 'failed';
    entry.error = err.message;
  }
  appendLog(SMS_LOG, entry);
  return entry;
}

async function notify({ email, phone, subject, smsBody, emailBody }) {
  const results = { email: null, sms: null };
  if (email) results.email = await sendEmail({ to: email, subject, body: emailBody });
  if (phone) results.sms = await sendSms({ to: phone, body: smsBody });
  return results;
}

module.exports = { sendEmail, sendSms, notify, EMAIL_LOG, SMS_LOG };