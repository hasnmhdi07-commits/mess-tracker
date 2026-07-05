const express = require('express');
const bcrypt = require('bcrypt');
const User = require('../models/User');

const router = express.Router();

// This route creates the very first user in the system — the one admin
// who will then use the normal /api/users route (which already requires
// an admin token) to add everyone else. Because no admin exists yet at
// the moment this runs, it can't be protected by requireAuth/requireAdmin
// like every other write in this app. Two independent conditions must
// both hold, not just one:
//
//   1. User.countDocuments() === 0 — the route permanently and
//      automatically disables itself the instant *any* user exists,
//      admin or not. There is no way to call this twice.
//   2. req.body.setupKey === process.env.SETUP_KEY — a secret that only
//      lives in your own .env file, never in the repo. This is what
//      stops a stranger from racing you to an empty, freshly-deployed
//      database and seeding themselves as admin before you get there.
//
// Condition 1 alone is not enough on a public deployment: "empty
// database" is a state anyone on the internet can observe and act on
// within the first few minutes after deploy, before you've logged in
// once. Condition 2 alone is also not enough long-term: without the
// count check, knowing the key would let you (or anyone who later
// learns it) mint additional admins indefinitely instead of exactly one.
router.post('/seed-admin', async (req, res) => {
  try {
    const existingUsers = await User.countDocuments();
    if (existingUsers > 0) {
      return res.status(403).json({
        error: 'Setup already completed. Ask an existing admin to add you from the Members page.'
      });
    }

    const { name, email, password, phone, setupKey } = req.body;

    if (!process.env.SETUP_KEY) {
      return res.status(500).json({ error: 'Server is missing SETUP_KEY — set it in .env before seeding.' });
    }
    if (setupKey !== process.env.SETUP_KEY) {
      return res.status(403).json({ error: 'Incorrect setup key.' });
    }
    if (!name || !email || !password || !phone) {
      return res.status(400).json({ error: 'Name, email, phone, and password are required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const admin = await User.create({
      name,
      email: email.toLowerCase().trim(),
      phone,
      passwordHash,
      role: 'admin',
      active: true
    });

    res.status(201).json({
      message: 'Admin account created. You can log in now.',
      user: { id: admin._id, name: admin.name, email: admin.email, role: admin.role }
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'That email is already in use.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Could not create admin account.' });
  }
});

// Lets the frontend show/hide the setup page appropriately without
// exposing anything sensitive — just a boolean.
router.get('/status', async (req, res) => {
  const existingUsers = await User.countDocuments();
  res.json({ setupComplete: existingUsers > 0 });
});

module.exports = router;
