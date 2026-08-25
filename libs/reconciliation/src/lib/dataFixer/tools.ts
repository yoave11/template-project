import { Transaction } from 'sequelize';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import {
  SyncModel,
  SyncTransactionModel,
  TransactionModel,
  TransactionRepository,
} from '@bismarck/database';
import {
  EtherscanClient,
  EtherscanTransaction,
  normalizeAddress,
} from '@bismarck/ethereum';
// `zod/v4`, not the package root. `betaZodTool` is typed against zod v4, and this project resolves
// zod 3.25.76 — the bridge release that ships v4 under this subpath. Importing from the root gives
// v3 types and every tool fails to typecheck.
import * as z from 'zod/v4';
import { AppliedAction, FixAction } from '../types';

const transactionRepository = new TransactionRepository();

const hashSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/, 'must be a 32-byte hex transaction hash');

export type FixerContext = {
  client: EtherscanClient;
  sync: SyncModel;
  dbTransaction: Transaction;
  applied: AppliedAction[];
};

/** Etherscan sends every field as a string; an absent value is an empty string. */
const toNullableString = (value: string): string | null => value || null;

const toRow = (transaction: EtherscanTransaction) => ({
  hash: transaction.hash,
  blockNumber: transaction.blockNumber,
  timestamp: new Date(Number(transaction.timeStamp) * 1000),
  fromAddress: normalizeAddress(transaction.from),
  toAddress: transaction.to ? normalizeAddress(transaction.to) : null,
  value: transaction.value,
  gas: toNullableString(transaction.gas),
  gasPrice: toNullableString(transaction.gasPrice),
  gasUsed: toNullableString(transaction.gasUsed),
  nonce: toNullableString(transaction.nonce),
  transactionIndex: transaction.transactionIndex
    ? Number(transaction.transactionIndex)
    : null,
  isError: transaction.isError === '1',
  contractAddress: transaction.contractAddress
    ? normalizeAddress(transaction.contractAddress)
    : null,
  methodId: toNullableString(transaction.methodId),
  functionName: toNullableString(transaction.functionName),
});

/**
 * Re-fetches the sync's range from Etherscan.
 *
 * Every tool below resolves truth this way rather than trusting the model. The model chooses
 * *which* row is wrong; the chain decides what the row should say.
 */
const fetchRange = (context: FixerContext): Promise<EtherscanTransaction[]> =>
  context.client.fetchNormalTransactions(
    context.sync.address,
    Number(context.sync.startBlock),
    Number(context.sync.endBlock),
  );

const record = (
  context: FixerContext,
  action: FixAction,
  details: string,
): string => {
  context.applied.push({ syncId: context.sync.id, action, details });

  return details;
};

/**
 * Tool errors are returned to the model as text rather than thrown.
 *
 * A thrown error aborts the run; a returned one lets the model correct course — usually by
 * abandoning a fix whose premise the chain does not support.
 */
export const buildDataFixerTools = (context: FixerContext) => [
  betaZodTool({
    name: 'insert_missing_tx',
    description:
      'Insert a transaction that the chain reports for this sync but the database is missing, ' +
      'and link it to the sync. The transaction is re-fetched from Etherscan; you supply only ' +
      'the hash.',
    inputSchema: z.object({ hash: hashSchema }),
    run: async ({ hash }) => {
      const chain = await fetchRange(context);
      const match = chain.find(
        (t) => t.hash.toLowerCase() === hash.toLowerCase(),
      );

      if (!match) {
        return `Refused: ${hash} is not in the chain result for blocks ${context.sync.startBlock}-${context.sync.endBlock}. It cannot be inserted as part of this sync.`;
      }

      const involvesWallet =
        normalizeAddress(match.from) === context.sync.address ||
        (match.to
          ? normalizeAddress(match.to) === context.sync.address
          : false);

      if (!involvesWallet) {
        return `Refused: ${hash} does not involve ${context.sync.address}.`;
      }

      const [stored] = await transactionRepository.upsertMany(
        [toRow(match)],
        context.dbTransaction,
      );

      await transactionRepository.linkToSync(
        context.sync.id,
        [stored.id],
        context.dbTransaction,
      );

      return record(
        context,
        'insert_missing_tx',
        `Inserted ${hash} from block ${match.blockNumber} and linked it to sync ${context.sync.id}.`,
      );
    },
  }),

  betaZodTool({
    name: 'delete_duplicate',
    description:
      'Remove a stored row that the chain does not report for this sync range, along with its ' +
      'link to the sync. Verified against Etherscan before deletion.',
    inputSchema: z.object({ hash: hashSchema }),
    run: async ({ hash }) => {
      const chain = await fetchRange(context);

      if (chain.some((t) => t.hash.toLowerCase() === hash.toLowerCase())) {
        return `Refused: ${hash} IS reported by the chain for this range. Deleting it would create the discrepancy you were asked to remove.`;
      }

      const stored = await TransactionModel.findOne({
        where: { hash },
        transaction: context.dbTransaction,
      });

      if (!stored) {
        return `Nothing to do: ${hash} is not stored.`;
      }

      await SyncTransactionModel.destroy({
        where: { syncId: context.sync.id, transactionId: stored.id },
        transaction: context.dbTransaction,
      });

      const remainingLinks = await SyncTransactionModel.count({
        where: { transactionId: stored.id },
        transaction: context.dbTransaction,
      });

      if (remainingLinks === 0) {
        await stored.destroy({ transaction: context.dbTransaction });
      }

      return record(
        context,
        'delete_duplicate',
        `Unlinked ${hash} from sync ${context.sync.id}` +
          (remainingLinks === 0
            ? ' and deleted the orphaned row.'
            : `; ${remainingLinks} other sync(s) still reference it, so the row was kept.`),
      );
    },
  }),

  betaZodTool({
    name: 'correct_value',
    description:
      'Overwrite one field of a stored transaction with the value Etherscan reports. You name ' +
      'the field; the replacement always comes from the chain.',
    inputSchema: z.object({
      hash: hashSchema,
      field: z.enum(['value', 'toAddress', 'timestamp']),
    }),
    run: async ({ hash, field }) => {
      const chain = await fetchRange(context);
      const match = chain.find(
        (t) => t.hash.toLowerCase() === hash.toLowerCase(),
      );

      if (!match) {
        return `Refused: ${hash} is not in the chain result for this range, so there is no authoritative value to copy.`;
      }

      const stored = await TransactionModel.findOne({
        where: { hash },
        transaction: context.dbTransaction,
      });

      if (!stored) {
        return `Refused: ${hash} is not stored. Use insert_missing_tx instead.`;
      }

      const chainRow = toRow(match);
      const before = String(stored.get(field));
      stored.set(field, chainRow[field]);
      await stored.save({ transaction: context.dbTransaction });

      return record(
        context,
        'correct_value',
        `Corrected ${field} on ${hash}: ${before} -> ${String(chainRow[field])}.`,
      );
    },
  }),
];
