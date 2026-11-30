import os from 'os';
import { env } from '../config/env.js';
import { Campaign } from '../models/Campaign.js';
import { Mailbox } from '../models/Mailbox.js';
import { MailboxDailyUsage } from '../models/MailboxDailyUsage.js';
import { Prospect } from '../models/Prospect.js';
import { SendJob, type ISendJob } from '../models/SendJob.js';
import { SentMessage } from '../models/SentMessage.js';
import { NylasSendError, sendNylasEmail } from '../services/nylasService.js';
import { renderTemplate } from '../services/templateService.js';

export function getUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getNextUtcMidnight(date: Date = new Date()): Date {
  const next = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 0, 0, 5, 0)
  );
  return next;
}

export async function reserveDailyQuota(
  mailboxId: ISendJob['mailboxId'],
  limit: number,
  now: Date = new Date()
): Promise<boolean> {
  const dateUtc = getUtcDateKey(now);

  // Ensure the daily usage document exists before atomic conditional increment
  await MailboxDailyUsage.updateOne(
    { mailboxId, dateUtc },
    { $setOnInsert: { count: 0 } },
    { upsert: true }
  );

  const updated = await MailboxDailyUsage.findOneAndUpdate(
    { mailboxId, dateUtc, count: { $lt: limit } },
    { $inc: { count: 1 } },
    { new: true }
  );

  return updated !== null;
}

export async function recoverStaleLocks(now: Date = new Date()): Promise<number> {
  const staleBefore = new Date(now.getTime() - env.staleLockMs);
  const staleJobs = await SendJob.find({
    status: 'processing',
    lockedAt: { $lt: staleBefore },
  });

  let recovered = 0;
  for (const job of staleJobs) {
    if (job.attempts >= job.maxAttempts) {
      job.status = 'failed';
      job.lastError = 'Worker lock timed out after max attempts';
    } else {
      job.status = 'queued';
      job.dueAt = now;
      job.lastError = 'Recovered from stale worker lock';
    }
    job.lockedAt = undefined;
    job.workerId = undefined;
    await job.save();
    recovered++;
  }
  return recovered;
}

export async function claimNextSendJob(
  workerId: string,
  now: Date = new Date()
): Promise<ISendJob | null> {
  return SendJob.findOneAndUpdate(
    {
      status: 'queued',
      dueAt: { $lte: now },
    },
    {
      $set: {
        status: 'processing',
        lockedAt: now,
        workerId,
      },
      $inc: { attempts: 1 },
    },
    {
      sort: { dueAt: 1 },
      new: true,
    }
  );
}

export interface ProcessJobOutcome {
  outcome: 'sent' | 'dry_run_sent' | 'cancelled' | 'deferred' | 'retried' | 'failed';
  reason?: string;
}

export async function processClaimedJob(
  job: ISendJob,
  options: { dryRun?: boolean; dailyLimit?: number; now?: Date } = {}
): Promise<ProcessJobOutcome> {
  const now = options.now || new Date();
  const isDryRun = options.dryRun ?? env.dryRun;

  // 1. Recheck Campaign, Mailbox, Prospect immediately before sending
  const [campaign, mailbox, prospect] = await Promise.all([
    Campaign.findById(job.campaignId),
    Mailbox.findById(job.mailboxId),
    Prospect.findById(job.prospectId),
  ]);

  if (!campaign) {
    await SendJob.updateOne(
      { _id: job._id },
      { $set: { status: 'cancelled', cancelReason: 'Campaign not found', lockedAt: undefined } }
    );
    return { outcome: 'cancelled', reason: 'Campaign not found' };
  }

  if (campaign.status === 'paused') {
    await SendJob.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'queued',
          dueAt: new Date(now.getTime() + 60_000),
          attempts: Math.max(0, job.attempts - 1),
          lastError: 'Campaign is paused; deferred',
          lockedAt: undefined,
        },
      }
    );
    return { outcome: 'deferred', reason: 'Campaign paused' };
  }

  if (campaign.status !== 'active') {
    await SendJob.updateOne(
      { _id: job._id },
      { $set: { status: 'cancelled', cancelReason: `Campaign is ${campaign.status}`, lockedAt: undefined } }
    );
    return { outcome: 'cancelled', reason: `Campaign is ${campaign.status}` };
  }

  if (!mailbox || mailbox.status !== 'connected') {
    await SendJob.updateOne(
      { _id: job._id },
      { $set: { status: 'cancelled', cancelReason: 'Mailbox disconnected', lockedAt: undefined } }
    );
    return { outcome: 'cancelled', reason: 'Mailbox disconnected' };
  }

  if (!prospect || prospect.status === 'replied' || prospect.repliedAt != null) {
    await SendJob.updateOne(
      { _id: job._id },
      { $set: { status: 'cancelled', cancelReason: 'Prospect already replied', lockedAt: undefined } }
    );
    return { outcome: 'cancelled', reason: 'Prospect already replied' };
  }

  const step = campaign.steps.find((s) => s.stepNumber === job.stepNumber);
  if (!step) {
    await SendJob.updateOne(
      { _id: job._id },
      { $set: { status: 'failed', lastError: `Step ${job.stepNumber} not found`, lockedAt: undefined } }
    );
    return { outcome: 'failed', reason: `Step ${job.stepNumber} not found` };
  }

  // 2. Enforce daily send limit per mailbox
  const effectiveLimit = options.dailyLimit ?? mailbox.dailyLimit ?? env.dailySendLimit;
  const quotaReserved = await reserveDailyQuota(mailbox._id, effectiveLimit, now);
  if (!quotaReserved) {
    const nextDue = getNextUtcMidnight(now);
    await SendJob.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'queued',
          dueAt: nextDue,
          attempts: Math.max(0, job.attempts - 1),
          lastError: 'Daily mailbox quota reached; deferred to next UTC day',
          lockedAt: undefined,
        },
      }
    );
    return { outcome: 'deferred', reason: 'Daily quota exhausted' };
  }

  // 3. Render templates
  const vars = {
    firstName: prospect.firstName,
    lastName: prospect.lastName,
    email: prospect.email,
    company: prospect.company,
    title: prospect.title,
  };
  const renderedSubject = renderTemplate(step.subject, vars);
  const renderedBody = renderTemplate(step.body, vars);

  // 4. Send via Nylas or DRY_RUN
  let messageId: string;
  let threadId: string;

  try {
    if (isDryRun) {
      messageId = `dryrun_msg_${job._id.toString()}`;
      threadId = prospect.lastThreadId || `dryrun_thread_${prospect._id.toString()}`;
      console.log(
        `[Worker][DRY_RUN] Simulated send step=${step.stepNumber} to=${prospect.email} subject="${renderedSubject}"`
      );
    } else {
      const sent = await sendNylasEmail({
        grantId: mailbox.grantId,
        toEmail: prospect.email,
        toName: `${prospect.firstName} ${prospect.lastName}`.trim() || prospect.email,
        subject: renderedSubject,
        body: renderedBody,
        replyToMessageId: prospect.lastMessageId,
      });
      messageId = sent.messageId;
      threadId = sent.threadId;
      console.log(
        `[Worker] Sent step=${step.stepNumber} to=${prospect.email} msgId=${messageId} threadId=${threadId}`
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown send error';
    const isTransient = err instanceof NylasSendError ? err.transient : true;

    if (isTransient && job.attempts < job.maxAttempts) {
      const backoffMs = env.retryBaseDelayMs * Math.pow(2, Math.max(0, job.attempts - 1));
      await SendJob.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'queued',
            dueAt: new Date(now.getTime() + backoffMs),
            lastError: msg,
            lockedAt: undefined,
          },
        }
      );
      return { outcome: 'retried', reason: msg };
    }

    await SendJob.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'failed',
          lastError: msg,
          lockedAt: undefined,
        },
      }
    );
    return { outcome: 'failed', reason: msg };
  }

  // 5. Persist SentMessage & mark SendJob sent
  await SentMessage.create({
    campaignId: campaign._id,
    prospectId: prospect._id,
    mailboxId: mailbox._id,
    sendJobId: job._id,
    stepNumber: step.stepNumber,
    toEmail: prospect.email,
    subject: renderedSubject,
    body: renderedBody,
    providerMessageId: messageId,
    providerThreadId: threadId,
    dryRun: isDryRun,
    sentAt: now,
  });

  await SendJob.updateOne(
    { _id: job._id },
    {
      $set: {
        status: 'sent',
        dryRun: isDryRun,
        providerMessageId: messageId,
        providerThreadId: threadId,
        sentAt: now,
        lockedAt: undefined,
      },
      $unset: { lastError: 1 },
    }
  );

  // 6. Atomically update prospect ONLY if they haven't replied while send was in-flight
  const updatedProspect = await Prospect.findOneAndUpdate(
    {
      _id: prospect._id,
      status: { $ne: 'replied' },
      $or: [{ repliedAt: null }, { repliedAt: { $exists: false } }],
    },
    {
      $set: {
        currentStep: step.stepNumber,
        lastMessageId: messageId,
        lastThreadId: threadId,
      },
    },
    { new: true }
  );

  if (!updatedProspect) {
    // Prospect replied in-flight; do NOT schedule next step
    return { outcome: isDryRun ? 'dry_run_sent' : 'sent', reason: 'Replied in-flight; stopped sequence' };
  }

  // 7. Schedule next step ONLY after successful send and ONLY if prospect remains eligible
  const sortedSteps = campaign.steps.slice().sort((a, b) => a.stepNumber - b.stepNumber);
  const nextStep = sortedSteps.find((s) => s.stepNumber > step.stepNumber);

  if (nextStep) {
    const nextDueAt = new Date(now.getTime() + nextStep.delayMinutes * 60_000);
    await SendJob.updateOne(
      {
        campaignId: campaign._id,
        prospectId: prospect._id,
        stepNumber: nextStep.stepNumber,
      },
      {
        $setOnInsert: {
          mailboxId: mailbox._id,
          status: 'queued',
          dueAt: nextDueAt,
          attempts: 0,
          maxAttempts: env.maxSendAttempts,
          dryRun: isDryRun,
        },
      },
      { upsert: true }
    );
  } else {
    await Prospect.updateOne(
      { _id: prospect._id, status: { $ne: 'replied' } },
      { $set: { status: 'completed' } }
    );
  }

  return { outcome: isDryRun ? 'dry_run_sent' : 'sent' };
}

export async function runWorkerTick(
  workerId: string = `worker_${os.hostname()}_${process.pid}`
): Promise<number> {
  await recoverStaleLocks();

  let processed = 0;
  // Drain due jobs up to a batch cap per tick
  for (let i = 0; i < 20; i++) {
    const job = await claimNextSendJob(workerId);
    if (!job) break;
    await processClaimedJob(job);
    processed++;
  }
  return processed;
}
