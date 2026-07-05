const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Hard auth — request fails with 401 if neither a JWT nor an X-Actor-Id
// header produces a valid user. Used for writes where we MUST know
// who pressed the button (meals/expenses/deposits/cleaning/member admin).
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    const user = await resolveUserFromRequest(token, req);
    if (!user) return res.status(401).json({ error: 'Missing auth token' });
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Best-effort auth — tries JWT first, then X-Actor-Id. Used for routes
// that should work for guests (whose picked member is in the X-Actor-Id
// header) and for admins alike. If neither produces a user, we still
// pass through with req.user = null so the handler can decide.
async function requireActor(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    const user = await resolveUserFromRequest(token, req);
    req.user = user || null;
  } catch {
    req.user = null;
  }
  next();
}

// Strict-admin gate. requireAuth must come first so req.user is set.
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

// Inverse of requireAdmin: only regular members may submit meals/expenses/
// deposits. Admins are observers on those routes — they manage members
// and approve cleaning, but they don't fill in their own meal counts
// (which would inflate the meal rate against their own bazar spend).
function requireMember(req, res, next) {
  if (!req.user || req.user.role !== 'member') {
    return res.status(403).json({ error: 'Members only — admins cannot submit entries' });
  }
  next();
}

async function resolveUserFromRequest(token, req) {
  if (token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(payload.id);
      if (user && user.active) return user;
    } catch {
      // fall through to X-Actor-Id — the actor may be a guest.
    }
  }
  const actorId = req.headers['x-actor-id'];
  if (actorId) {
    const user = await User.findById(actorId);
    if (user && user.active) return user;
  }
  return null;
}

module.exports = { requireAuth, requireActor, requireAdmin, requireMember };
