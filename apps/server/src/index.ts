// Must stay first: it populates the environment before any module reads it at import time.
import './loadEnv';

import { createApp } from './server';
import { initializeDatabase } from '@bismarck/database';

const PORT = process.env['PORT'] || 5000;

/**
 * `POST /reconcile` runs three agents inline and can take minutes. Node's defaults would cut the
 * connection long before the work finishes — `requestTimeout` defaults to five minutes and
 * `headersTimeout` to one — so both are raised past the pipeline's own budget.
 */
const readTotalTimeoutMs = (): number =>
  parseInt(process.env['RECONCILE_TOTAL_TIMEOUT_MS'] || '900000');

const start = async () => {
  await initializeDatabase();

  const app = createApp();

  const server = app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  const timeoutMs = readTotalTimeoutMs() + 60_000;
  server.requestTimeout = timeoutMs;
  server.headersTimeout = timeoutMs;
};

start().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
