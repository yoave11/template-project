import * as dotenv from 'dotenv';
dotenv.config();

import { createApp } from './server';
import { initializeDatabase } from '@bismarck/database';

const PORT = process.env['PORT'] || 5000;

const start = async () => {
  await initializeDatabase();

  const app = createApp();

  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
};

start().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
