import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { SendJob } from '../models/SendJob.js';
import { runWorkerTick } from '../worker/sendWorker.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.query.status) {
    filter.status = req.query.status;
  }
  if (req.query.campaignId) {
    filter.campaignId = req.query.campaignId;
  }

  const [jobs, counts] = await Promise.all([
    SendJob.find(filter)
      .populate('campaignId', 'name')
      .populate('prospectId', 'firstName lastName email')
      .populate('mailboxId', 'email')
      .sort({ updatedAt: -1 })
      .limit(150)
      .lean(),
    SendJob.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const statusCounts: Record<string, number> = {
    queued: 0,
    processing: 0,
    sent: 0,
    failed: 0,
    cancelled: 0,
  };
  for (const c of counts) {
    statusCounts[c._id] = c.count;
  }

  res.json({ jobs, statusCounts });
});

router.post('/:id/retry', requireAuth, async (req, res) => {
  const job = await SendJob.findById(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'Job not found' });
    return;
  }
  if (job.status !== 'failed') {
    res.status(400).json({ error: 'Only failed jobs can be retried' });
    return;
  }

  job.status = 'queued';
  job.dueAt = new Date();
  job.attempts = 0;
  job.lastError = undefined;
  await job.save();

  res.json({ job });
});

router.post('/tick', requireAuth, async (_req, res) => {
  const processed = await runWorkerTick('manual-api-tick');
  res.json({ processed });
});

export default router;
