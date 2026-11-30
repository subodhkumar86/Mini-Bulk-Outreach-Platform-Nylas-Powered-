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
  });
});

export default router;
