# Mini Bulk Outreach Platform (Nylas-Powered)

A full-stack email outreach sequencer built with **Next.js (TypeScript + Tailwind CSS)**, **Node.js / Express (TypeScript)**, **MongoDB**, and **Docker**, powered by **Nylas API v3** for mailbox OAuth, outbound sending, and real-time inbound reply webhooks.

---

## 1. Architecture Overview

```
┌──────────────┐      HTTP/JWT      ┌──────────────────┐       Mongoose       ┌───────────┐
│   Frontend   │ ─────────────────▶ │   Express API    │ ───────────────────▶ │  MongoDB  │
│  (Next.js)   │                    │  (server.ts)     │ ◀─────────────────── │  (Source  │
└──────────────┘                    └──────────────────┘                      │ of Truth) │
                                              ▲                               └───────────┘
                                              │ Nylas Webhook                       ▲
                                              │ (HMAC-SHA256)                       │ Atomic
                                     ┌────────┴─────────┐                           │ Claim
                                     │   Nylas API v3   │ ◀───── Send / OAuth ──────┴───────┐
                                     └──────────────────┘                     ┌─────────────┴──────┐
                                                                              │   SendJob Worker   │
                                                                              │ (worker/index.ts)  │
                                                                              └────────────────────┘
```

### Core Components
- **Frontend (`frontend/`)**: Next.js App Router UI for operator login, Dashboard metrics, Nylas OAuth mailbox management, Campaign & Sequence builder, CSV prospect importer, Reply Inbox, and SendJob monitoring.
- **API (`backend/src/server.ts`)**: Express REST API handling operator JWT auth, Nylas OAuth v3 callbacks, campaign/prospect management, and idempotent Nylas webhook ingestion.
- **Worker (`backend/src/worker/index.ts`)**: Standalone background process polling due `SendJob` documents, enforcing daily mailbox quotas, sending emails via Nylas v3 (or `DRY_RUN=true`), retrying transient failures with exponential backoff, and scheduling the next step only after a successful send.
- **MongoDB**: Single source of truth with unique compound indexes to enforce data integrity at the database layer.

---

## 2. Database Design & Key Invariants

- **`Mailbox`**: Stores `grantId` (unique), `email`, `provider`, `status` (`connected` | `disconnected`), and `dailyLimit`.
- **`MailboxDailyUsage`**: Unique index `{ mailboxId: 1, dateUtc: 1 }` tracks daily sends per mailbox using the **UTC calendar day (`YYYY-MM-DD`)** boundary.
- **`Campaign`**: Stores `mailboxId`, `status` (`draft` | `active` | `paused` | `completed`), and ordered `steps` (minimum 2 steps with `stepNumber`, `delayMinutes`, `subject`, `body`).
- **`Prospect`**: Unique index `{ campaignId: 1, email: 1 }` prevents duplicate prospects in the same campaign. Tracks `status`, `currentStep`, `lastThreadId`, `lastMessageId`, `repliedAt`, and `replyClassification`.
- **`SendJob`**:
  - Unique index `{ campaignId: 1, prospectId: 1, stepNumber: 1 }` prevents duplicate scheduling at the DB level.
  - Compound index `{ status: 1, dueAt: 1 }` enables fast polling.
- **`SentMessage`**: Persists `providerMessageId` and `providerThreadId` (indexed) for every sent step so inbound replies to *any* step can be matched.
- **`InboundReply` & `WebhookEvent`**: Unique indexes on `providerMessageId` and `eventId` guarantee idempotent webhook processing.

---

## 3. Worker Reliability, Concurrency & Edge Cases

### Atomic Job Claiming
The worker claims jobs using `SendJob.findOneAndUpdate({ status: 'queued', dueAt: { $lte: now } }, { $set: { status: 'processing', lockedAt: now, workerId }, $inc: { attempts: 1 } }, { sort: { dueAt: 1 }, new: true })`. Multiple worker instances cannot claim the same job.

### Pre-Send Recheck & In-Flight Send Race
Immediately before calling Nylas, the worker re-fetches `Campaign`, `Mailbox`, and `Prospect`. If the prospect has already replied (`status === 'replied'` or `repliedAt != null`), the mailbox is disconnected, or the campaign is no longer active, the job is cancelled (or deferred if paused).
- **In-flight race**: If a prospect replies *after* the pre-send check passes and *while* the Nylas HTTP request is in flight, the webhook handler atomically sets `Prospect.status = 'replied'` and cancels all `queued` jobs. After the Nylas call returns, the worker performs a conditional atomic update on `Prospect` (`status: { $ne: 'replied' }`, `repliedAt` unset). Because that update matches 0 documents, the worker **does not schedule the next step**.

### Crash Recovery & Residual Risk
If a worker crashes while holding a `processing` lock, `recoverStaleLocks` sweeps jobs where `lockedAt < now - STALE_LOCK_MS` and resets them to `queued` (or `failed` if `attempts >= maxAttempts`).
- **Residual risk (at-least-once delivery)**: If Nylas accepts and delivers an email *and* the worker process crashes before persisting `SentMessage` and marking `SendJob` as `sent`, stale-lock recovery will re-queue the job, which could send a duplicate email. True exactly-once delivery across external SMTP/API boundaries is not guaranteed without provider-side idempotency keys.

### Daily Mailbox Quota (UTC Day Boundary)
Before sending, `reserveDailyQuota` ensures a `MailboxDailyUsage` document exists for `(mailboxId, YYYY-MM-DD UTC)` and atomically increments `count` only if `count < dailyLimit`. When exhausted, the job is deferred to `00:00:05 UTC` of the next day without consuming a retry attempt.

### Follow-Up Threading Choice
Follow-up steps pass `reply_to_message_id: prospect.lastMessageId` to Nylas v3 so follow-ups appear as **threaded replies** in the recipient's inbox. Because every `SentMessage` records both `providerMessageId` and `providerThreadId`, replies to *any* step in the sequence are matched reliably.

---

## 4. Nylas OAuth & Webhook Setup

1. Create a free Nylas developer account and application at [dashboard.nylas.com](https://dashboard.nylas.com).
2. Configure OAuth Redirect URI:
   - Local: `http://localhost:4000/api/mailboxes/nylas/callback`
   - Public (ngrok/deployed): `https://<your-public-domain>/api/mailboxes/nylas/callback`
3. Copy `NYLAS_CLIENT_ID`, `NYLAS_CLIENT_SECRET`, and `NYLAS_API_KEY` into `.env`.
4. Start a public HTTPS tunnel (e.g. `ngrok http 4000`) for webhooks.
5. In the Nylas Dashboard, create a Webhook pointing to:
   - `https://<your-public-domain>/api/webhooks/nylas`
   - Subscribe to trigger: **`message.created`**
   - Copy the generated webhook secret into `NYLAS_WEBHOOK_SECRET` in `.env`.
   - `GET /api/webhooks/nylas?challenge=...` handles the Nylas verification handshake automatically, and `POST /api/webhooks/nylas` validates `x-nylas-signature` using HMAC-SHA256.

---

## 5. Running the Application

### Option A: Docker Compose (Recommended)
1. Copy `.env.example` to `.env` and fill in your credentials (`OPERATOR_PASSWORD`, `JWT_SECRET`, Nylas keys):
   ```bash
   cp .env.example .env
   ```
2. Build and start all services (`mongo`, `api`, `worker`, `frontend`):
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:3000` and sign in with `OPERATOR_EMAIL` / `OPERATOR_PASSWORD`.

### Option B: Local Development (Node.js 20+ & MongoDB)
1. Start MongoDB locally (default `mongodb://127.0.0.1:27017/outreach_task`).
2. Copy `.env.example` to `.env` inside `backend/` (or export env vars).
3. Start API & Worker:
   ```bash
   cd backend
   npm install
   npm run dev        # Terminal 1: API on :4000
   npm run dev:worker # Terminal 2: Worker polling MongoDB
   ```
4. Start Frontend:
   ```bash
   cd frontend
   npm install
   npm run dev        # Terminal 3: Next.js on :3000
   ```

---

## 6. Testing

Automated unit and integration tests use **Vitest**, **Supertest**, and **`mongodb-memory-server`** (no external MongoDB or Nylas account required to run tests):

```bash
cd backend
npm run typecheck
npm test
```

Covered scenarios:
- Rule-based classifier against `task_assets/sample_classify_replies.json` (`INTERESTED`, `NOT_INTERESTED`, `OOO_AUTOMATED`, `OTHER`)
- CSV validation & deduplication + template variable rendering
- End-to-end API flow: login -> campaign creation -> CSV import -> activation -> `DRY_RUN=true` send -> Nylas webhook handshake & HMAC signature -> reply matching, classification & sequence stop -> duplicate webhook idempotency
- Concurrent worker atomic job claiming (two workers racing on one job)
- Daily mailbox quota enforcement & next-UTC-day deferral
- Transient Nylas error retry with backoff & terminal failure marking

---

## 7. Trade-offs & Known Limitations
- **Single-operator auth**: Uses environment-configured operator credentials and JWT; multi-tenancy/RBAC is intentionally out of scope.
- **Polling worker**: Uses MongoDB `findOneAndUpdate` polling (`WORKER_POLL_MS`, default 3s) instead of Redis/BullMQ to keep MongoDB as the single source of truth with minimal operational footprint.
- **At-least-once send semantics**: Documented above in Crash Recovery.
- **Rule-based classification default**: Works offline with zero paid API keys; optional OpenAI classification (`OPENAI_API_KEY`) automatically falls back to rule-based on error or timeout so reply stopping is never blocked.
