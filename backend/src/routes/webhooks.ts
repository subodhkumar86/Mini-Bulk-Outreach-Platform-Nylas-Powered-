import crypto from 'crypto';
import express, { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { verifyNylasWebhookSignature } from '../services/nylasService.js';
import { processNylasWebhook, type NylasWebhookPayload } from '../services/webhookService.js';

const router = Router();

router.get('/logs', requireAuth, async (_req, res) => {
  const events = await WebhookEvent.find().sort({ processedAt: -1 }).limit(100).lean();
  res.json({ events });
});

// Authenticated local/demo simulator for testing inbound reply matching & sequence stop
router.post('/simulate-reply', requireAuth, express.json(), async (req, res) => {
  const { fromEmail, fromName, subject, body, threadId } = req.body as {
    fromEmail?: string;
    fromName?: string;
    subject?: string;
    body?: string;
    threadId?: string;
  };

  if (!fromEmail || !body) {
    res.status(400).json({ error: 'fromEmail and body are required' });
    return;
  }

  const uid = crypto.randomBytes(6).toString('hex');
  const payload: NylasWebhookPayload = {
    id: `sim_evt_${uid}`,
    type: 'message.created',
    data: {
      object: {
        id: `sim_msg_${uid}`,
        thread_id: threadId,
        subject: subject || 'Re: Outreach',
        from: [{ name: fromName || fromEmail, email: fromEmail.trim().toLowerCase() }],
        body,
        snippet: body.slice(0, 160),
        date: Math.floor(Date.now() / 1000),
      },
    },
  };

  const result = await processNylasWebhook(payload);
  res.json(result);
});

// Nylas webhook verification handshake
router.get('/nylas', (req, res) => {
  const challenge = req.query.challenge;
  if (typeof challenge === 'string' && challenge.length > 0) {
    res.status(200).type('text/plain').send(challenge);
    return;
  }
  res.status(400).send('Missing challenge parameter');
});

// Nylas webhook event receiver (uses raw body for HMAC-SHA256 verification)
router.post(
  '/nylas',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body || {}));

    const signature = req.header('x-nylas-signature');
    if (!verifyNylasWebhookSignature(rawBody, signature)) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }

    let payload: NylasWebhookPayload;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as NylasWebhookPayload;
    } catch {
      res.status(400).json({ error: 'Invalid JSON payload' });
      return;
    }

    try {
      const result = await processNylasWebhook(payload);
      res.status(200).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Webhook processing failed';
      res.status(500).json({ error: msg });
    }
  }
);

export default router;
