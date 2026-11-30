import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';

const router = Router();

router.post('/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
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
