import express, { Express } from 'express';
import cors from 'cors';
import { itemRoutes } from './routes/items';

export const createApp = (): Express => {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
  });

  app.use('/items', itemRoutes);

  return app;
};
