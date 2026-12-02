import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import authRouter from './routes/auth.js';
import campaignsRouter from './routes/campaigns.js';
import dashboardRouter from './routes/dashboard.js';
import inboxRouter from './routes/inbox.js';
import jobsRouter from './routes/jobs.js';
import mailboxesRouter from './routes/mailboxes.js';
import webhooksRouter from './routes/webhooks.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    })
  );

  // Mount webhooks BEFORE express.json() so HMAC verification receives the raw body
  app.use('/api/webhooks', webhooksRouter);

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      dryRun: env.dryRun,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/mailboxes', mailboxesRouter);
  app.use('/api/campaigns', campaignsRouter);
  app.use('/api/inbox', inboxRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/jobs', jobsRouter);

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[API Error]', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
