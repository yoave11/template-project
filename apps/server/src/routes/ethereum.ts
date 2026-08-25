import { Router, Request, Response } from 'express';
import { EtherscanClient, normalizeAddress } from '@bismarck/ethereum';
import { asyncHandler } from '../middleware/asyncHandler';
import {
  addressQuerySchema,
  startSyncSchema,
  transactionsQuerySchema,
} from '../schemas/syncSchemas';
import { startSync } from '../services/syncService';
import { getWalletBalance, getWalletTransactions } from '../services/walletService';
import {
  serializeBalance,
  serializeBlockRange,
  serializeTransaction,
} from '../serializers/ethereumSerializers';

/**
 * Schemas are parsed inside the handlers rather than through the `validate` middleware, so that
 * query parameters and body share one path and stay fully typed. `ZodError` is translated to a
 * 400 by the central error handler.
 *
 * The client is resolved lazily so that creating the app does not require `ETHERSCAN_API_KEY`;
 * only a request that actually calls Etherscan does.
 */
export const createEthereumRoutes = (getClient: () => EtherscanClient): Router => {
  const router = Router();

  router.post(
    '/start_sync',
    asyncHandler(async (req: Request, res: Response) => {
      const body = startSyncSchema.parse(req.body);

      await startSync(getClient(), {
        address: body.address,
        startBlock: body.start_block,
        endBlock: body.end_block,
      });

      res.json({
        message: `Sync completed for wallet ${normalizeAddress(body.address)}`,
      });
    })
  );

  router.get(
    '/transactions',
    asyncHandler(async (req: Request, res: Response) => {
      const query = transactionsQuerySchema.parse(req.query);

      const { transactions, syncs } = await getWalletTransactions(query.address, {
        limit: query.limit,
        offset: query.offset,
      });

      res.json({
        transactions: transactions.map(serializeTransaction),
        block_ranges: syncs.map(serializeBlockRange),
      });
    })
  );

  router.get(
    '/balance',
    asyncHandler(async (req: Request, res: Response) => {
      const query = addressQuerySchema.parse(req.query);
      const sync = await getWalletBalance(query.address);

      res.json(serializeBalance(sync));
    })
  );

  return router;
};
