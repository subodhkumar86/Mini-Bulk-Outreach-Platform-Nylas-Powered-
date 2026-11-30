import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { Mailbox } from './models/Mailbox.js';
import { runWorkerTick } from './worker/sendWorker.js';

async function main() {
  // Force DRY_RUN=true for safe local testing without Nylas keys
  process.env.DRY_RUN = 'true';
  env.dryRun = true;

  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  await connectDB(uri);
  console.log(`[LocalDev] In-memory MongoDB started at ${uri}`);

  // Seed a demo connected mailbox for local DRY_RUN testing
  await Mailbox.updateOne(
    { grantId: 'demo_grant_local' },
    {
      $setOnInsert: {
        email: 'demo-sender@outreach.local',
        provider: 'nylas-sandbox',
        status: 'connected',
        dailyLimit: env.dailySendLimit,
        connectedAt: new Date(),
      },
    },
    { upsert: true }
  );

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[LocalDev][API] Listening on http://localhost:${env.port} (DRY_RUN=true)`);
    console.log(`[LocalDev][Auth] Login with ${env.operatorEmail} / ${env.operatorPassword}`);
  });

  // Start worker polling loop in-process
  let running = true;
  const shutdown = async () => {
    running = false;
    await disconnectDB();
    await mongod.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  while (running) {
    try {
      await runWorkerTick('local-dev-worker');
    } catch (err) {
      console.error('[LocalDev][Worker] Error:', err);
    }
    await new Promise((r) => setTimeout(r, env.workerPollMs));
  }
}

main().catch((err) => {
  console.error('[LocalDev] Fatal error:', err);
  process.exit(1);
});
