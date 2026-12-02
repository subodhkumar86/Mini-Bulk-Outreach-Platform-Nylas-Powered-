import bcrypt from 'bcryptjs';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { User } from '../models/User.js';

const router = Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/register', async (req, res) => {
  const { name, email, password } = req.body as {
    name?: string;
    email?: string;
    password?: string;
  };

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    res.status(400).json({ error: 'Invalid email format' });
    return;
  }

  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters' });
    return;
  }

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing || normalizedEmail === env.operatorEmail.toLowerCase()) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    name: name?.trim() || undefined,
    email: normalizedEmail,
    passwordHash,
  });

  const token = jwt.sign({ email: user.email, name: user.name }, env.jwtSecret, {
    expiresIn: '24h',
  });

  res.status(201).json({
    token,
    operator: { email: user.email, name: user.name },
  });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();

  // Check registered users in MongoDB first
  const user = await User.findOne({ email: normalizedEmail });
  if (user) {
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }
    const token = jwt.sign({ email: user.email, name: user.name }, env.jwtSecret, {
      expiresIn: '24h',
    });
    res.json({ token, operator: { email: user.email, name: user.name } });
    return;
  }

  // Fallback to default operator credentials from environment
  if (
    normalizedEmail !== env.operatorEmail.toLowerCase() ||
    password !== env.operatorPassword
  ) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const token = jwt.sign({ email: env.operatorEmail }, env.jwtSecret, { expiresIn: '24h' });
  res.json({
    token,
    operator: { email: env.operatorEmail },
  });
});

router.get('/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ operator: req.operator });
});

export default router;
