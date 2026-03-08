import express, { Express } from 'express';
import cors from 'cors';
import { itemRoutes } from './routes/items';
import { cpuUsageRoutes } from './routes/cpuUsage';

export const createApp = (): Express => {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
  });

  app.use('/items', itemRoutes);
  app.use('/api/v1/cpu-usage', cpuUsageRoutes);

  return app;
};
