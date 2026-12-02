import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { Campaign, type ICampaignStep } from '../models/Campaign.js';
import { Mailbox } from '../models/Mailbox.js';
import { Prospect } from '../models/Prospect.js';
import { SendJob } from '../models/SendJob.js';
import { SentMessage } from '../models/SentMessage.js';
import { parseProspectsCsv } from '../services/csvService.js';

const router = Router();

router.get('/', requireAuth, async (_req, res) => {
  const campaigns = await Campaign.find()
    .populate('mailboxId', 'email status provider')
    .sort({ createdAt: -1 })
    .lean();

  const prospectCounts = await Prospect.aggregate([
    {
      $group: {
        _id: '$campaignId',
        total: { $sum: 1 },
        replied: { $sum: { $cond: [{ $eq: ['$status', 'replied'] }, 1, 0] } },
        active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
      },
    },
  ]);
  const countMap = new Map(prospectCounts.map((c) => [c._id.toString(), c]));

  const result = campaigns.map((c) => {
    const stats = countMap.get(c._id.toString()) || { total: 0, replied: 0, active: 0 };
    return {
      ...c,
      stats,
    };
  });

  res.json({ campaigns: result });
});

router.post('/', requireAuth, async (req, res) => {
  const { name, mailboxId, steps } = req.body as {
    name?: string;
    mailboxId?: string;
    steps?: ICampaignStep[];
  };

  if (!name || !name.trim()) {
    res.status(400).json({ error: 'Campaign name is required' });
    return;
  }
  if (!mailboxId) {
    res.status(400).json({ error: 'mailboxId is required' });
    return;
  }
  if (!Array.isArray(steps) || steps.length < 2) {
    res.status(400).json({ error: 'Campaign must have at least 2 email steps' });
    return;
  }

  const mailbox = await Mailbox.findById(mailboxId);
  if (!mailbox) {
    res.status(404).json({ error: 'Selected mailbox not found' });
    return;
  }

  const normalizedSteps = steps.map((s, idx) => ({
    stepNumber: idx + 1,
    delayMinutes: Math.max(0, Number(s.delayMinutes) || 0),
    subject: (s.subject || '').trim(),
    body: (s.body || '').trim(),
  }));

  if (normalizedSteps.some((s) => !s.subject || !s.body)) {
    res.status(400).json({ error: 'Every step must have a subject and body' });
    return;
  }

  const campaign = await Campaign.create({
    name: name.trim(),
    mailboxId: mailbox._id,
    steps: normalizedSteps,
    status: 'draft',
  });

  res.status(201).json({ campaign });
});

router.get('/:id', requireAuth, async (req, res) => {
  const campaign = await Campaign.findById(req.params.id)
    .populate('mailboxId', 'email status provider')
    .lean();

  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }

  const [prospects, jobs, sentMessages] = await Promise.all([
    Prospect.find({ campaignId: campaign._id }).sort({ createdAt: 1 }).lean(),
    SendJob.find({ campaignId: campaign._id }).sort({ updatedAt: -1 }).limit(100).lean(),
    SentMessage.find({ campaignId: campaign._id }).sort({ sentAt: -1 }).limit(100).lean(),
  ]);

  res.json({ campaign, prospects, jobs, sentMessages });
});

router.post('/:id/prospects/import', requireAuth, async (req, res) => {
  const campaign = await Campaign.findById(req.params.id);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }

  const { csv } = req.body as { csv?: string };
  if (!csv || !csv.trim()) {
    res.status(400).json({ error: 'CSV content is required' });
    return;
  }

  let parsed;
  try {
    parsed = parseProspectsCsv(csv);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to parse CSV';
    res.status(400).json({ error: `Invalid CSV format: ${msg}` });
    return;
  }

  const existing = await Prospect.find({
    campaignId: campaign._id,
    email: { $in: parsed.validRows.map((r) => r.email) },
  })
    .select('email')
    .lean();

  const existingSet = new Set(existing.map((e) => e.email));
  const toInsert = parsed.validRows.filter((r) => !existingSet.has(r.email));
  const skippedExisting = parsed.validRows
    .filter((r) => existingSet.has(r.email))
    .map((r) => r.email);

  let insertedCount = 0;
  if (toInsert.length > 0) {
    const docs = toInsert.map((r) => ({
      campaignId: campaign._id,
      firstName: r.firstName,
      lastName: r.lastName,
      email: r.email,
      company: r.company,
      title: r.title,
      status: 'pending' as const,
      currentStep: 0,
    }));
    const created = await Prospect.insertMany(docs, { ordered: false });
    insertedCount = created.length;

    // If campaign is already active, schedule step 1 for newly imported prospects
    if (campaign.status === 'active' && campaign.steps.length > 0) {
      const step1 = campaign.steps[0];
      const dueAt = new Date(Date.now() + step1.delayMinutes * 60_000);
      for (const p of created) {
        await Prospect.updateOne({ _id: p._id }, { $set: { status: 'active' } });
        await SendJob.updateOne(
          { campaignId: campaign._id, prospectId: p._id, stepNumber: step1.stepNumber },
          {
            $setOnInsert: {
              mailboxId: campaign.mailboxId,
              status: 'queued',
              dueAt,
              attempts: 0,
              maxAttempts: env.maxSendAttempts,
              dryRun: env.dryRun,
            },
          },
          { upsert: true }
        );
      }
    }
  }

  res.json({
    imported: insertedCount,
    skippedDuplicates: [...parsed.duplicateInCsv, ...skippedExisting],
    invalidRows: parsed.invalidRows,
  });
});

router.post('/:id/activate', requireAuth, async (req, res) => {
  const campaign = await Campaign.findById(req.params.id);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }

  const mailbox = await Mailbox.findById(campaign.mailboxId);
  if (!mailbox || mailbox.status !== 'connected') {
    res.status(400).json({ error: 'Connected mailbox is required before activating campaign' });
    return;
  }

  if (campaign.steps.length < 2) {
    res.status(400).json({ error: 'Campaign must have at least 2 steps' });
    return;
  }

  const prospects = await Prospect.find({
    campaignId: campaign._id,
    status: { $in: ['pending', 'active'] },
  });

  if (prospects.length === 0) {
    res.status(400).json({ error: 'Import at least one prospect before activating' });
    return;
  }

  const step1 = campaign.steps.slice().sort((a, b) => a.stepNumber - b.stepNumber)[0];
  const now = new Date();
  const dueAt = new Date(now.getTime() + step1.delayMinutes * 60_000);

  let scheduledCount = 0;
  for (const prospect of prospects) {
    if (prospect.status === 'pending') {
      prospect.status = 'active';
      await prospect.save();
    }

    // Only schedule step 1 if prospect has not started yet
    if (prospect.currentStep === 0 && !prospect.repliedAt) {
      const result = await SendJob.updateOne(
        {
          campaignId: campaign._id,
          prospectId: prospect._id,
          stepNumber: step1.stepNumber,
        },
        {
          $setOnInsert: {
            mailboxId: campaign.mailboxId,
            status: 'queued',
            dueAt,
            attempts: 0,
            maxAttempts: env.maxSendAttempts,
            dryRun: env.dryRun,
          },
        },
        { upsert: true }
      );
      if (result.upsertedCount > 0) {
        scheduledCount++;
      }
    }
  }

  campaign.status = 'active';
  if (!campaign.activatedAt) {
    campaign.activatedAt = now;
  }
  await campaign.save();

  res.json({
    campaign,
    scheduledJobs: scheduledCount,
  });
});

router.post('/:id/pause', requireAuth, async (req, res) => {
  const campaign = await Campaign.findByIdAndUpdate(
    req.params.id,
    { $set: { status: 'paused' } },
    { new: true }
  );
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }
  res.json({ campaign });
});

router.post('/:id/resume', requireAuth, async (req, res) => {
  const campaign = await Campaign.findByIdAndUpdate(
    req.params.id,
    { $set: { status: 'active' } },
    { new: true }
  );
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }
  res.json({ campaign });
});

router.delete('/:id', requireAuth, async (req, res) => {
  const campaign = await Campaign.findById(req.params.id);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }
  if (campaign.status === 'active') {
    res.status(400).json({ error: 'Pause the campaign before deleting it' });
    return;
  }

  await Promise.all([
    Prospect.deleteMany({ campaignId: campaign._id }),
    SendJob.deleteMany({ campaignId: campaign._id }),
    SentMessage.deleteMany({ campaignId: campaign._id }),
    campaign.deleteOne(),
  ]);

  res.json({ deleted: true });
});

export default router;
