import crypto from 'crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Campaign } from '../src/models/Campaign.js';
import { InboundReply } from '../src/models/InboundReply.js';
import { Mailbox } from '../src/models/Mailbox.js';
import { MailboxDailyUsage } from '../src/models/MailboxDailyUsage.js';
import { Prospect } from '../src/models/Prospect.js';
import { SendJob } from '../src/models/SendJob.js';
import { SentMessage } from '../src/models/SentMessage.js';
import { User } from '../src/models/User.js';
import { WebhookEvent } from '../src/models/WebhookEvent.js';
import * as nylasService from '../src/services/nylasService.js';
import { claimNextSendJob, processClaimedJob } from '../src/worker/sendWorker.js';

let mongod: MongoMemoryServer;
const app = createApp();

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([
    Mailbox.deleteMany({}),
    MailboxDailyUsage.deleteMany({}),
    Campaign.deleteMany({}),
    Prospect.deleteMany({}),
    SendJob.deleteMany({}),
    SentMessage.deleteMany({}),
    InboundReply.deleteMany({}),
    WebhookEvent.deleteMany({}),
    User.deleteMany({}),
  ]);
  vi.restoreAllMocks();
});

async function loginAndGetToken(): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: env.operatorEmail, password: env.operatorPassword });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

describe('Outreach Platform End-to-End Integration', () => {
  it('allows registering a new user account and logging in', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Subodh Kumar',
      email: 'subodh.new@example.com',
      password: 'password123',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.token).toBeTruthy();

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'subodh.new@example.com',
      password: 'password123',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTruthy();
  });

  it('protects API routes and allows operator login', async () => {
    const unauth = await request(app).get('/api/campaigns');
    expect(unauth.status).toBe(401);

    const token = await loginAndGetToken();
    const authRes = await request(app)
      .get('/api/campaigns')
      .set('Authorization', `Bearer ${token}`);
    expect(authRes.status).toBe(200);
  });

  it('handles full flow: campaign -> CSV import -> activate -> dry-run send -> webhook reply -> stop sequence & idempotency', async () => {
    const token = await loginAndGetToken();

    const mailbox = await Mailbox.create({
      email: 'sender@test.local',
      grantId: 'grant_test_1',
      status: 'connected',
      dailyLimit: 20,
    });

    const createRes = await request(app)
      .post('/api/campaigns')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Test Campaign',
        mailboxId: mailbox.id,
        steps: [
          {
            stepNumber: 1,
            delayMinutes: 0,
            subject: 'Hi {{firstName}}',
            body: 'Hello {{firstName}} from {{company}}',
          },
          {
            stepNumber: 2,
            delayMinutes: 5,
            subject: 'Re: Hi {{firstName}}',
            body: 'Following up',
          },
        ],
      });
    expect(createRes.status).toBe(201);
    const campaignId = createRes.body.campaign._id as string;

    const csv = [
      'firstName,lastName,email,company,title',
      'Aisha,Khan,aisha@prospect.test,Northwind,Head of Growth',
      'Rohan,Mehta,rohan@prospect.test,BrightForge,Founder',
    ].join('\n');

    const importRes = await request(app)
      .post(`/api/campaigns/${campaignId}/prospects/import`)
      .set('Authorization', `Bearer ${token}`)
      .send({ csv });
    expect(importRes.status).toBe(200);
    expect(importRes.body.imported).toBe(2);

    const activateRes = await request(app)
      .post(`/api/campaigns/${campaignId}/activate`)
      .set('Authorization', `Bearer ${token}`);
    expect(activateRes.status).toBe(200);
    expect(activateRes.body.scheduledJobs).toBe(2);

    // Worker claims and processes step 1 in dry-run mode
    const job1 = await claimNextSendJob('worker-1');
    expect(job1).not.toBeNull();
    const outcome1 = await processClaimedJob(job1!, { dryRun: true });
    expect(outcome1.outcome).toBe('dry_run_sent');

    // Step 2 should now be queued for that prospect
    const step2Job = await SendJob.findOne({
      campaignId,
      prospectId: job1!.prospectId,
      stepNumber: 2,
    });
    expect(step2Job).not.toBeNull();
    expect(step2Job!.status).toBe('queued');

    const sentMsg = await SentMessage.findOne({ sendJobId: job1!._id });
    expect(sentMsg).not.toBeNull();
    expect(sentMsg!.dryRun).toBe(true);

    // Webhook handshake GET
    const challengeRes = await request(app).get('/api/webhooks/nylas?challenge=abc123');
    expect(challengeRes.status).toBe(200);
    expect(challengeRes.text).toBe('abc123');

    // Simulate inbound reply webhook matching thread_id
    const webhookPayload = {
      id: 'evt_test_001',
      type: 'message.created',
      data: {
        object: {
          id: 'msg_in_001',
          thread_id: sentMsg!.providerThreadId,
          subject: 'Re: Hi Aisha',
          from: [{ name: 'Aisha Khan', email: sentMsg!.toEmail }],
          to: [{ name: 'Sender', email: 'sender@test.local' }],
          body: 'Sounds good — can we do a quick call Thursday?',
        },
      },
    };

    const rawBody = JSON.stringify(webhookPayload);
    const prevSecret = env.nylasWebhookSecret;
    env.nylasWebhookSecret = 'test-webhook-secret';
    const sig = crypto.createHmac('sha256', env.nylasWebhookSecret).update(rawBody).digest('hex');

    const whRes = await request(app)
      .post('/api/webhooks/nylas')
      .set('Content-Type', 'application/json')
      .set('x-nylas-signature', sig)
      .send(rawBody);
    expect(whRes.status).toBe(200);
    expect(whRes.body.status).toBe('processed');
    expect(whRes.body.classification).toBe('INTERESTED');
    expect(whRes.body.cancelledJobs).toBe(1);

    // Step 2 job must be cancelled
    const cancelledStep2 = await SendJob.findById(step2Job!._id);
    expect(cancelledStep2!.status).toBe('cancelled');

    // Repeated webhook delivery must be idempotent
    const whDup = await request(app)
      .post('/api/webhooks/nylas')
      .set('Content-Type', 'application/json')
      .set('x-nylas-signature', sig)
      .send(rawBody);
    expect(whDup.status).toBe(200);
    expect(whDup.body.status).toBe('duplicate');
    expect(await InboundReply.countDocuments()).toBe(1);

    env.nylasWebhookSecret = prevSecret;
  });

  it('prevents concurrent workers from claiming the same SendJob', async () => {
    const mailbox = await Mailbox.create({
      email: 'sender@test.local',
      grantId: 'grant_conc_1',
      status: 'connected',
    });
    const campaign = await Campaign.create({
      name: 'Concurrency Campaign',
      mailboxId: mailbox._id,
      status: 'active',
      steps: [
        { stepNumber: 1, delayMinutes: 0, subject: 'S1', body: 'B1' },
        { stepNumber: 2, delayMinutes: 5, subject: 'S2', body: 'B2' },
      ],
    });
    const prospect = await Prospect.create({
      campaignId: campaign._id,
      email: 'p1@test.local',
      status: 'active',
    });
    await SendJob.create({
      campaignId: campaign._id,
      prospectId: prospect._id,
      mailboxId: mailbox._id,
      stepNumber: 1,
      status: 'queued',
      dueAt: new Date(Date.now() - 1000),
    });

    const [c1, c2] = await Promise.all([
      claimNextSendJob('worker-a'),
      claimNextSendJob('worker-b'),
    ]);

    const claimed = [c1, c2].filter(Boolean);
    expect(claimed).toHaveLength(1);
  });

  it('enforces daily mailbox quota and defers excess jobs', async () => {
    const mailbox = await Mailbox.create({
      email: 'quota@test.local',
      grantId: 'grant_quota_1',
      status: 'connected',
      dailyLimit: 1,
    });
    const campaign = await Campaign.create({
      name: 'Quota Campaign',
      mailboxId: mailbox._id,
      status: 'active',
      steps: [
        { stepNumber: 1, delayMinutes: 0, subject: 'S1', body: 'B1' },
        { stepNumber: 2, delayMinutes: 5, subject: 'S2', body: 'B2' },
      ],
    });
    const p1 = await Prospect.create({ campaignId: campaign._id, email: 'q1@test.local', status: 'active' });
    const p2 = await Prospect.create({ campaignId: campaign._id, email: 'q2@test.local', status: 'active' });

    await SendJob.create([
      { campaignId: campaign._id, prospectId: p1._id, mailboxId: mailbox._id, stepNumber: 1, status: 'queued', dueAt: new Date() },
      { campaignId: campaign._id, prospectId: p2._id, mailboxId: mailbox._id, stepNumber: 1, status: 'queued', dueAt: new Date() },
    ]);

    const j1 = await claimNextSendJob('w1');
    const r1 = await processClaimedJob(j1!, { dryRun: true, dailyLimit: 1 });
    expect(r1.outcome).toBe('dry_run_sent');

    const j2 = await claimNextSendJob('w1');
    const r2 = await processClaimedJob(j2!, { dryRun: true, dailyLimit: 1 });
    expect(r2.outcome).toBe('deferred');

    const deferredJob = await SendJob.findById(j2!._id);
    expect(deferredJob!.status).toBe('queued');
    expect(deferredJob!.dueAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('retries transient Nylas failures and marks terminal failure at maxAttempts', async () => {
    vi.spyOn(nylasService, 'sendNylasEmail').mockRejectedValue(
      new nylasService.NylasSendError('Rate limited', true, 429)
    );

    const mailbox = await Mailbox.create({
      email: 'retry@test.local',
      grantId: 'grant_retry_1',
      status: 'connected',
    });
    const campaign = await Campaign.create({
      name: 'Retry Campaign',
      mailboxId: mailbox._id,
      status: 'active',
      steps: [
        { stepNumber: 1, delayMinutes: 0, subject: 'S1', body: 'B1' },
        { stepNumber: 2, delayMinutes: 5, subject: 'S2', body: 'B2' },
      ],
    });
    const p = await Prospect.create({ campaignId: campaign._id, email: 'r1@test.local', status: 'active' });
    const job = await SendJob.create({
      campaignId: campaign._id,
      prospectId: p._id,
      mailboxId: mailbox._id,
      stepNumber: 1,
      status: 'queued',
      dueAt: new Date(),
      maxAttempts: 2,
    });

    // Attempt 1 -> retried
    const claimed1 = await claimNextSendJob('w1');
    const res1 = await processClaimedJob(claimed1!, { dryRun: false });
    expect(res1.outcome).toBe('retried');

    // Force dueAt to now for attempt 2
    await SendJob.updateOne({ _id: job._id }, { $set: { dueAt: new Date() } });
    const claimed2 = await claimNextSendJob('w1');
    const res2 = await processClaimedJob(claimed2!, { dryRun: false });
    expect(res2.outcome).toBe('failed');

    const finalJob = await SendJob.findById(job._id);
    expect(finalJob!.status).toBe('failed');
    expect(finalJob!.lastError).toContain('Rate limited');
  });
});
