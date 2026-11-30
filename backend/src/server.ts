import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { createApp } from './app.js';

async function main() {
  await connectDB();
  console.log('[API] Connected to MongoDB');

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[API] Listening on port ${env.port} (DRY_RUN=${env.dryRun})`);
  });
}

main().catch((err) => {
  console.error('[API] Fatal startup error:', err);
  process.exit(1);
});
