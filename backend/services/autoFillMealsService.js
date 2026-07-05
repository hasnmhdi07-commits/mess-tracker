// Auto-fill missing meal entries.
//
// Runs nightly at 20:00 (8pm) via jobs/scheduledJobs.js. For every
// active non-admin member who has NO MealEntry for "today" yet, this
// service inserts one with all counts zeroed out as a normal entry.
// That keeps the daily record complete without marking the row as
// skipped.
//
// Safety net: the upsert is keyed on {user, date} (the unique index
// defined in MealEntry) so two concurrent runs — e.g. the cron at
// 22:00 and a manual admin button both firing within the same second
// — won't double-write. Only members WITHOUT an entry are eligible;
// any real submission wins.

const MealEntry = require('../models/MealEntry');
const User = require('../models/User');

// Normalise a Date to the start of its UTC day. We use UTC to match how
// MealRoute stores `new Date(date)` (which the digest already groups by
// at midnight UTC, see mealRateService.getRecentMealDetails).
function startOfDayUtc(d) {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
}

async function autoFillMissingMeals(now = new Date()) {
  const day = startOfDayUtc(now);

  // Find every active member who has neither posted an entry today nor
  // an auto-fill for today. Admins are excluded per existing route
  // semantics ("only members may submit meals").
  const members = await User.find({ active: true, role: 'member' })
    .select('_id name')
    .lean();

  if (members.length === 0) {
    return { filled: 0, skipped: 0, members: 0 };
  }

  const memberIds = members.map((m) => m._id);
  const existing = await MealEntry.find({
    user: { $in: memberIds },
    date: day
  }).select('user').lean();

  const existingSet = new Set(existing.map((e) => String(e.user)));
  const missing = members.filter((m) => !existingSet.has(String(m._id)));

  if (missing.length === 0) {
    return { filled: 0, skipped: existing.length, members: members.length };
  }

  // Bulk insert. If two runs race, the unique {user, date} index saves
  // us from duplicate-key errors — Mongo will reject the second one,
  // which we swallow.
  const docs = missing.map((m) => ({
    user: m._id,
    date: day,
    breakfast: 0,
    lunch: 0,
    dinner: 0,
    skipped: false,
    skipReason: ''
  }));

  try {
    await MealEntry.insertMany(docs, { ordered: false });
  } catch (err) {
    // WriteErrors (code 11000) on the unique index are the only ones we
    // expect. Anything else should still be surfaced.
    if (err && err.writeErrors) {
      const dupes = err.writeErrors.filter((w) => w.code === 11000).length;
      if (dupes !== err.writeErrors.length) {
        throw err;
      }
    } else {
      throw err;
    }
  }

  return {
    filled: docs.length,
    skipped: existing.length,
    members: members.length,
    day: day.toISOString()
  };
}

module.exports = {
  autoFillMissingMeals
};
