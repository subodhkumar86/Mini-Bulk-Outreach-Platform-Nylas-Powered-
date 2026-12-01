import os from 'os';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { runWorkerTick } from './worker/sendWorker.js';

async function main() {
  await connectDB();
  console.log('[API] Connected to MongoDB');

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[API] Listening on port ${env.port} (DRY_RUN=${env.dryRun})`);
  });

  if (process.env.RUN_WORKER_IN_PROCESS === 'true') {
    const workerId = `inproc_${os.hostname()}_${process.pid}`;
    console.log(`[API][Worker] In-process worker enabled (${workerId})`);
    setInterval(() => {
      runWorkerTick(workerId).catch((err) => {
        console.error('[API][Worker] Tick error:', err);
      });
    }, env.workerPollMs);
  }
}

main().catch((err) => {
  console.error('[API] Fatal startup error:', err);
  process.exit(1);
});
