import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export interface AuthRequest extends Request {
  operator?: { email: string };
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const apiKey = req.header('x-api-key');
  if (apiKey && env.adminApiKey && apiKey === env.adminApiKey) {
    req.operator = { email: env.operatorEmail };
    next();
    return;
  }

  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: missing Bearer token' });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as { email: string };
    req.operator = { email: decoded.email };
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized: invalid or expired token' });
  }
}
