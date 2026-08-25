import { Router, Request, Response } from 'express';
import { EtherscanClient } from '@bismarck/ethereum';
import { reconcile } from '@bismarck/reconciliation';
import { asyncHandler } from '../middleware/asyncHandler';
import { reconcileSchema } from '../schemas/reconcileSchemas';
import { serializeReconciliation } from '../serializers/reconcileSerializers';

/**
 * Synchronous by design — the task specifies that the explanation comes back as the response.
 *
 * That makes this a request measured in minutes rather than milliseconds, which is the main
 * engineering compromise in this feature. The budgets in `readReconciliationConfig` bound it, and
 * `index.ts` raises the server's own timeouts to match. A job queue is the right production
 * answer; `libs/redis` is already here if that trade is revisited.
 */
export const createReconcileRoutes = (
  getClient: () => EtherscanClient,
): Router => {
  const router = Router();

  router.post(
    '/reconcile',
    asyncHandler(async (req: Request, res: Response) => {
      const body = reconcileSchema.parse(req.body);
      const result = await reconcile(getClient(), body.address);

      res.json(serializeReconciliation(result));
    }),
  );

  return router;
};
