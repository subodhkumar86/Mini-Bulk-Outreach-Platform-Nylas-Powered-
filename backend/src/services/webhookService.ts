import { InboundReply } from '../models/InboundReply.js';
import { Mailbox } from '../models/Mailbox.js';
import { Prospect, type ReplyClassification } from '../models/Prospect.js';
import { SendJob } from '../models/SendJob.js';
import { SentMessage } from '../models/SentMessage.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { classifyReply } from './classifierService.js';

export interface NylasWebhookPayload {
  id?: string;
  type?: string;
  data?: {
    object?: {
      id?: string;
      grant_id?: string;
      thread_id?: string;
      in_reply_to?: string;
      subject?: string;
      from?: Array<{ name?: string; email?: string }>;
      to?: Array<{ name?: string; email?: string }>;
      body?: string;
      snippet?: string;
      date?: number;
    };
  };
}

export interface WebhookProcessResult {
  status: 'processed' | 'duplicate' | 'ignored';
  reason?: string;
  replyId?: string;
  classification?: ReplyClassification;
  cancelledJobs?: number;
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function processNylasWebhook(
  payload: NylasWebhookPayload
): Promise<WebhookProcessResult> {
  const eventId = payload.id || `evt_${payload.data?.object?.id || Date.now()}`;
  const eventType = payload.type || 'unknown';

  // 1. Idempotency check by webhook event ID
  const existingEvent = await WebhookEvent.findOne({ eventId });
  if (existingEvent) {
    return { status: 'duplicate', reason: 'Webhook event already processed' };
  }

  // Only process inbound message.created events
  if (eventType !== 'message.created') {
    await WebhookEvent.create({
      eventId,
      type: eventType,
      status: 'ignored',
      note: `Unsupported event type: ${eventType}`,
    });
    return { status: 'ignored', reason: `Unsupported event type: ${eventType}` };
  }

  const msg = payload.data?.object;
  if (!msg || !msg.id) {
    await WebhookEvent.create({
      eventId,
      type: eventType,
      status: 'ignored',
      note: 'Missing message object or id',
    });
    return { status: 'ignored', reason: 'Missing message object' };
  }

  // 2. Idempotency check by provider message ID
  const existingReply = await InboundReply.findOne({ providerMessageId: msg.id });
  if (existingReply) {
    await WebhookEvent.create({
      eventId,
      type: eventType,
      status: 'ignored',
      note: 'Duplicate providerMessageId',
    });
    return { status: 'duplicate', reason: 'Message already processed', replyId: existingReply.id };
  }

  const fromEmail = (msg.from?.[0]?.email || '').trim().toLowerCase();
  const fromName = msg.from?.[0]?.name || '';
  const toEmail = (msg.to?.[0]?.email || '').trim().toLowerCase();

  if (!fromEmail) {
    await WebhookEvent.create({
      eventId,
      type: eventType,
      status: 'ignored',
      note: 'Missing sender email',
    });
    return { status: 'ignored', reason: 'Missing sender email' };
  }

  // 3. Ignore outbound echoes sent by our own connected mailboxes
  const ownMailbox = await Mailbox.findOne({ email: fromEmail });
  if (ownMailbox) {
    await WebhookEvent.create({
      eventId,
      type: eventType,
      status: 'ignored',
      note: 'Outbound echo from connected mailbox',
    });
    return { status: 'ignored', reason: 'Outbound echo from own mailbox' };
  }

  // 4. Match reply to SentMessage / Prospect / Campaign
  let matchedSent = msg.thread_id
    ? await SentMessage.findOne({ providerThreadId: msg.thread_id }).sort({ sentAt: -1 })
    : null;

  if (!matchedSent && msg.in_reply_to) {
    matchedSent = await SentMessage.findOne({ providerMessageId: msg.in_reply_to });
  }

  let prospect = matchedSent ? await Prospect.findById(matchedSent.prospectId) : null;

  // Fallback: match by sender email among prospects that have been contacted (active/replied/completed)
  if (!prospect) {
    prospect = await Prospect.findOne({
      email: fromEmail,
      status: { $in: ['active', 'completed', 'replied'] },
    }).sort({ updatedAt: -1 });
  }

  if (!prospect) {
    await WebhookEvent.create({
      eventId,
      type: eventType,
      status: 'ignored',
      note: `Unrelated inbound email from ${fromEmail}`,
    });
    return { status: 'ignored', reason: 'No matching campaign prospect found' };
  }

  // 5. Stop sequence IMMEDIATELY before classification (classification failure must not block stopping)
  const now = new Date();
  await Prospect.updateOne(
    { _id: prospect._id },
    {
      $set: {
        status: 'replied',
        repliedAt: prospect.repliedAt || now,
      },
    }
  );

  const cancelResult = await SendJob.updateMany(
    {
      campaignId: prospect.campaignId,
      prospectId: prospect._id,
      status: 'queued',
    },
    {
      $set: {
        status: 'cancelled',
        cancelReason: 'Prospect replied',
      },
    }
  );

  // 6. Classify reply (never fail sequence stop if classifier throws)
  const rawBody = msg.body || msg.snippet || '';
  const cleanText = stripHtml(rawBody) || msg.subject || '';
  let classification: ReplyClassification = 'OTHER';
  let classificationSource: 'rule' | 'openai' | 'fallback' = 'rule';

  try {
    const res = await classifyReply(cleanText);
    classification = res.classification;
    classificationSource = res.source;
  } catch {
    classification = 'OTHER';
    classificationSource = 'fallback';
  }

  await Prospect.updateOne(
    { _id: prospect._id },
    { $set: { replyClassification: classification } }
  );

  // 7. Persist InboundReply & WebhookEvent
  const reply = await InboundReply.create({
    campaignId: prospect.campaignId,
    prospectId: prospect._id,
    mailboxId: matchedSent?.mailboxId,
    matchedStepNumber: matchedSent?.stepNumber ?? prospect.currentStep,
    providerMessageId: msg.id,
    providerThreadId: msg.thread_id || matchedSent?.providerThreadId,
    webhookEventId: eventId,
    fromEmail,
    fromName,
    toEmail,
    subject: msg.subject || '',
    body: cleanText,
    snippet: msg.snippet || cleanText.slice(0, 160),
    classification,
    classificationSource,
    receivedAt: msg.date ? new Date(msg.date * 1000) : now,
  });

  await WebhookEvent.create({
    eventId,
    type: eventType,
    status: 'processed',
    note: `Matched prospect ${prospect.email}, cancelled ${cancelResult.modifiedCount} jobs`,
  });

  return {
    status: 'processed',
    replyId: reply.id,
    classification,
    cancelledJobs: cancelResult.modifiedCount,
  };
}
