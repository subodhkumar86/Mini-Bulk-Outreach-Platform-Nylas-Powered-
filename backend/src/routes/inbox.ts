import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { InboundReply } from '../models/InboundReply.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.query.classification) {
    filter.classification = req.query.classification;
  }
  if (req.query.campaignId) {
    filter.campaignId = req.query.campaignId;
  }

  const replies = await InboundReply.find(filter)
    .populate('campaignId', 'name')
    .populate('prospectId', 'firstName lastName email company title')
    .sort({ receivedAt: -1 })
    .limit(100)
    .lean();

  res.json({ replies });
});

export default router;
