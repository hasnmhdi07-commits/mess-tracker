# Mess Tracker

A MERN app for shared-house meal tracking, bazar/expense splitting, and a
toilet-cleaning rotation — with an admin daily-digest approval workflow.

## How the money works

Total approved bazar expense ÷ total approved meals eaten = **meal rate**.
Each member's cost = their meal count × meal rate. Balance = deposited − cost.
Only `status: 'approved'` documents count, so nothing affects anyone's
balance until admin has reviewed it in the daily digest.

## How the cleaning rotation works

Each active member gets a `CleaningTask` every 10 days, in join-date order.
A task moves through: `scheduled → notified → pending_review → approved`
(or `rejected`, which re-notifies the same member). Approving a task closes
it and immediately schedules that member's next turn, 10 days out.
Adding/removing a member reflows the whole rotation automatically.

## How the daily digest works

Every night at 11:30pm (see `backend/jobs/scheduledJobs.js`), a cron job
groups everything still `pending` for that date — meal entries, expenses,
deposits, cleaning confirmations — into one `DailyDigest`. Admin reviews it
as a batch: approve everything, reject everything, or check individual
items to flag them (excluded from the approval, sent back to the owner)
without blocking the rest of the day.

## Running it

**Backend**
```
cd backend
cp .env.example .env   # fill in MONGO_URI and a real JWT_SECRET
npm install
npm run dev             # nodemon, http://localhost:5000
```

**Frontend**
```
cd frontend
npm install
npm run dev              # http://localhost:5173
```

**First admin account**: there's no open signup route — every `/api/users`
POST requires an existing admin token, which is a chicken-and-egg problem
for the very first account. That's what `/setup` is for:

1. Set `SETUP_KEY` in `backend/.env` to your own long random value
   (don't use the placeholder in `.env.example`).
2. Visit `http://localhost:5173/setup` (this page is intentionally not
   linked from the nav bar — you just have to know the URL, same as the
   key).
3. Fill in your name/email/password plus the `SETUP_KEY` value, submit.
4. From then on, `/setup` permanently refuses to create another account
   — `POST /api/setup/seed-admin` checks `User.countDocuments() === 0`
   before doing anything, so it's structurally a one-time action, not
   just a suggestion. Add everyone else from the in-app Members page.

If you ever need a *second* admin from scratch (e.g. you reset the
database), the same `/setup` flow works again since the user table is
empty again — the `SETUP_KEY` is what prevents anyone else from doing
the same on your live deployment.

## What's not built yet

- Real-time push (currently poll-based notifications — swap in Socket.io
  later if the always-on feel matters to you)
- Email/SMS delivery for notifications (in-app only right now)
- Editing an approved entry (currently locked — would need an
  admin-initiated correction flow)
