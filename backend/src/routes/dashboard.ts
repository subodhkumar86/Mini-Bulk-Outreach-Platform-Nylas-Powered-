import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { Campaign } from '../models/Campaign.js';
import { InboundReply } from '../models/InboundReply.js';
import { Mailbox } from '../models/Mailbox.js';
import { Prospect } from '../models/Prospect.js';
import { SendJob } from '../models/SendJob.js';
import { SentMessage } from '../models/SentMessage.js';

const router = Router();

router.get('/stats', requireAuth, async (_req, res) => {
  const [
    totalProspects,
    realSentEmails,
    simulatedSentEmails,
    replies,
    interestedReplies,
    failedSends,
    activeCampaigns,
    connectedMailboxes,
    queuedJobs,
    recentSends,
    recentReplies,
  ] = await Promise.all([
    Prospect.countDocuments(),
    SentMessage.countDocuments({ dryRun: false }),
    SentMessage.countDocuments({ dryRun: true }),
    InboundReply.countDocuments(),
    InboundReply.countDocuments({ classification: 'INTERESTED' }),
    SendJob.countDocuments({ status: 'failed' }),
    Campaign.countDocuments({ status: 'active' }),
    Mailbox.countDocuments({ status: 'connected' }),
    SendJob.countDocuments({ status: 'queued' }),
    SentMessage.find().sort({ sentAt: -1 }).limit(5).select('toEmail subject stepNumber dryRun sentAt').lean(),
    InboundReply.find().sort({ receivedAt: -1 }).limit(5).select('fromEmail subject classification receivedAt').lean(),
  ]);

  res.json({
    totalProspects,
    sentEmails: realSentEmails + simulatedSentEmails,
    realSentEmails,
    simulatedSentEmails,
    replies,
    interestedReplies,
    failedSends,
    activeCampaigns,
    connectedMailboxes,
    queuedJobs,
    dryRun: env.dryRun,
    recentSends,
    recentReplies,
  });
});

export default router;
