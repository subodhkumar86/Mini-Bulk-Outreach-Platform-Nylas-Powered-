import crypto from 'crypto';
import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { Mailbox } from '../models/Mailbox.js';
import { MailboxDailyUsage } from '../models/MailboxDailyUsage.js';
import {
  exchangeCodeForGrant,
  getNylasAuthUrl,
  isNylasConfigured,
  revokeNylasGrant,
} from '../services/nylasService.js';

const router = Router();

function getTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

router.get('/', requireAuth, async (_req, res) => {
  const mailboxes = await Mailbox.find().sort({ createdAt: -1 }).lean();
  const todayUtc = getTodayUtc();
  const usages = await MailboxDailyUsage.find({ dateUtc: todayUtc }).lean();
  const usageMap = new Map(usages.map((u) => [u.mailboxId.toString(), u.count]));

  const result = mailboxes.map((mb) => ({
    ...mb,
    sentToday: usageMap.get(mb._id.toString()) || 0,
  }));

  res.json({
    mailboxes: result,
    nylasConfigured: isNylasConfigured(),
  });
});

router.get('/nylas/connect', requireAuth, (req, res) => {
  if (!isNylasConfigured()) {
    res.status(400).json({
      error:
        'Nylas is not configured. Set NYLAS_CLIENT_ID and NYLAS_API_KEY in environment variables.',
    });
    return;
  }

  const state = crypto.randomBytes(16).toString('hex');
  const url = getNylasAuthUrl(state);

  if (req.query.redirect === 'true') {
    res.redirect(url);
    return;
  }
  res.json({ url });
});

router.get('/nylas/callback', async (req, res) => {
  const code = req.query.code as string | undefined;
  const error = req.query.error as string | undefined;

  if (error) {
    res.redirect(`${env.frontendUrl}/mailboxes?error=${encodeURIComponent(error)}`);
    return;
  }

  if (!code) {
    res.status(400).json({ error: 'Missing OAuth authorization code' });
    return;
  }

  try {
    const grant = await exchangeCodeForGrant(code);
    // Reuse existing mailbox record for this grantId or email so reconnecting doesn't leave duplicate rows
    const mailbox = await Mailbox.findOneAndUpdate(
      { $or: [{ grantId: grant.grantId }, { email: grant.email }] },
      {
        $set: {
          grantId: grant.grantId,
          email: grant.email,
          provider: grant.provider,
          status: 'connected',
          dailyLimit: env.dailySendLimit,
          connectedAt: new Date(),
        },
        $unset: { disconnectedAt: 1 },
      },
      { upsert: true, new: true }
    );

    // Clean up any leftover disconnected duplicates for the same email
    await Mailbox.deleteMany({
      email: grant.email,
      _id: { $ne: mailbox._id },
      status: 'disconnected',
    });

    res.redirect(`${env.frontendUrl}/mailboxes?connected=1`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'OAuth callback failed';
    res.redirect(`${env.frontendUrl}/mailboxes?error=${encodeURIComponent(msg)}`);
  }
});

router.post('/:id/disconnect', requireAuth, async (req, res) => {
  const mailbox = await Mailbox.findById(req.params.id);
  if (!mailbox) {
    res.status(404).json({ error: 'Mailbox not found' });
    return;
  }

  await revokeNylasGrant(mailbox.grantId);
  mailbox.status = 'disconnected';
  mailbox.disconnectedAt = new Date();
  await mailbox.save();

  res.json({ mailbox });
});

router.delete('/:id', requireAuth, async (req, res) => {
  const mailbox = await Mailbox.findById(req.params.id);
  if (!mailbox) {
    res.status(404).json({ error: 'Mailbox not found' });
    return;
  }
  if (mailbox.status === 'connected') {
    res.status(400).json({ error: 'Disconnect the mailbox before removing it' });
    return;
  }
  await mailbox.deleteOne();
  res.json({ deleted: true });
});

export default router;
