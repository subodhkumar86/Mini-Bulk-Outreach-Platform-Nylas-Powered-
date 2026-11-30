import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: parseInt(process.env.PORT || '4000', 10),
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/outreach_task',
  appUrl: process.env.APP_URL || 'http://localhost:4000',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  jwtSecret: process.env.JWT_SECRET || 'dev-jwt-secret-change-me',
  adminApiKey: process.env.ADMIN_API_KEY || 'dev-admin-key-change-me',
  operatorEmail: process.env.OPERATOR_EMAIL || 'operator@outreach.local',
  operatorPassword: process.env.OPERATOR_PASSWORD || 'admin123',

  // Worker
  workerPollMs: parseInt(process.env.WORKER_POLL_MS || '3000', 10),
  maxSendAttempts: parseInt(process.env.MAX_SEND_ATTEMPTS || '3', 10),
  dailySendLimit: parseInt(process.env.DAILY_SEND_LIMIT || '20', 10),
  dryRun: process.env.DRY_RUN === 'true',
  retryBaseDelayMs: parseInt(process.env.RETRY_BASE_DELAY_MS || '5000', 10),
  staleLockMs: parseInt(process.env.STALE_LOCK_MS || '120000', 10),

  // Nylas v3
  nylasApiKey: process.env.NYLAS_API_KEY || '',
  nylasClientId: process.env.NYLAS_CLIENT_ID || '',
  nylasClientSecret: process.env.NYLAS_CLIENT_SECRET || '',
  nylasApiUri: (process.env.NYLAS_API_URI || 'https://api.us.nylas.com').replace(/\/+$/, ''),
  nylasRedirectUri:
    process.env.NYLAS_REDIRECT_URI || 'http://localhost:4000/api/mailboxes/nylas/callback',
  nylasWebhookSecret: process.env.NYLAS_WEBHOOK_SECRET || '',

  // Optional AI classification
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
};
