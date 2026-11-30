import os from 'os';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { runWorkerTick } from './sendWorker.js';

let running = true;
const workerId = `worker_${os.hostname()}_${process.pid}`;

async function loop() {
  await connectDB();
  console.log(
    `[Worker] Started (${workerId}) | poll=${env.workerPollMs}ms | dailyLimit=${env.dailySendLimit} | DRY_RUN=${env.dryRun}`
  );

  while (running) {
    try {
      await runWorkerTick(workerId);
    } catch (err) {
      console.error('[Worker] Tick error:', err);
    }
    await new Promise((resolve) => setTimeout(resolve, env.workerPollMs));
  }

  await disconnectDB();
  console.log('[Worker] Stopped cleanly');
}

process.on('SIGINT', () => {
  running = false;
});
process.on('SIGTERM', () => {
  running = false;
});

loop().catch((err) => {
  console.error('[Worker] Fatal error:', err);
  process.exit(1);
});
