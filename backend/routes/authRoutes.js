const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required' });
    }
    const user = await User.findOne({ email, active: true });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    // bcrypt throws hard if either argument is missing/null/undefined.
    // Wrap it so any malformed request returns 401 instead of crashing
    // the process via an unhandled promise rejection (Node 24 default).
    let valid = false;
    try {
      valid = await user.comparePassword(password);
    } catch {
      valid = false;
    }
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role }
    });
  } catch (err) {
    console.error('[auth] login failed:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

module.exports = router;