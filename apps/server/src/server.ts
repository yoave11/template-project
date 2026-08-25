import express, { Express } from 'express';
import cors from 'cors';
import { createEtherscanClient, EtherscanClient } from '@bismarck/ethereum';
import { itemRoutes } from './routes/items';
import { createEthereumRoutes } from './routes/ethereum';
import { createReconcileRoutes } from './routes/reconcile';
import { errorHandler } from './middleware/errorHandler';

export type AppDependencies = {
  /** Injected by tests. Omitted in production, where the client is built from the environment. */
  etherscanClient?: EtherscanClient;
};

export const createApp = (dependencies: AppDependencies = {}): Express => {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
  });

  const getClient = () =>
    dependencies.etherscanClient ?? createEtherscanClient();

  app.use('/items', itemRoutes);
  app.use('/', createEthereumRoutes(getClient));
  app.use('/', createReconcileRoutes(getClient));

  app.use(errorHandler);

  return app;
};
