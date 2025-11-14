const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const { authMiddleware } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');
const router = express.Router();

router.post('/signup',
  body('name').isLength({ min: 2 }),
  body('email').isEmail(),
  body('password').isLength({ min: 6 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const { name, email, password } = req.body;
    try {
      let user = await User.findOne({ email });
      if (user) return res.status(400).json({ message: 'Email already in use' });
      user = new User({ name, email, password });
      await user.save();
      const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET || 'secret', { expiresIn: '7d' });
      res.json({ user: { id: user._id, name: user.name, email: user.email }, token });
    } catch (err) {
      res.status(500).json({ message: 'Server error' });
    }
  }
);

router.post('/login',
  body('email').isEmail(),
  body('password').isLength({ min: 1 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const { email, password } = req.body;
    try {
      const user = await User.findOne({ email });
      if (!user) return res.status(400).json({ message: 'Invalid credentials' });
      const ok = await user.comparePassword(password);
      if (!ok) return res.status(400).json({ message: 'Invalid credentials' });
      const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET || 'secret', { expiresIn: '7d' });
      res.json({ user: { id: user._id, name: user.name, email: user.email }, token });
    } catch (err) {
      res.status(500).json({ message: 'Server error' });
    }
  }
);

router.get('/me', authMiddleware, (req, res) => {
  res.json(req.user);
});

// get list of users (protected)
router.get('/users', authMiddleware, async (req, res) => {
  try {
    const users = await User.find({ _id: { $ne: req.user._id } }).select('name email avatar');
    res.json(users);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;

