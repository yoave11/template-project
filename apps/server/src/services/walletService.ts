import {
  FindTransactionsOptions,
  SyncModel,
  SyncRepository,
  TransactionModel,
  TransactionRepository,
} from '@bismarck/database';
import { normalizeAddress } from '@bismarck/ethereum';
import { NotFoundError } from '../errors/httpErrors';

const syncRepository = new SyncRepository();
const transactionRepository = new TransactionRepository();

export type WalletTransactions = {
  transactions: TransactionModel[];
  syncs: SyncModel[];
};

/**
 * Reads everything stored for an address.
 *
 * Transactions match on either side of the transfer, which is the literal reading of "all
 * transactions stored in the database for the given address". One consequence: syncing wallet B
 * makes a B-to-X transaction visible under address X, so `transactions` can be non-empty while
 * `syncs` is empty.
 */
export const getWalletTransactions = async (
  address: string,
  options: FindTransactionsOptions = {}
): Promise<WalletTransactions> => {
  const normalized = normalizeAddress(address);

  const [transactions, syncs] = await Promise.all([
    transactionRepository.findByAddress(normalized, options),
    syncRepository.findByAddress(normalized),
  ]);

  return { transactions, syncs };
};

/** Returns the newest stored balance snapshot. Performs no Etherscan call. */
export const getWalletBalance = async (address: string): Promise<SyncModel> => {
  const normalized = normalizeAddress(address);
  const sync = await syncRepository.findLatestBalance(normalized);

  if (!sync) {
    throw new NotFoundError(
      `No balance stored for wallet ${normalized}. Run POST /start_sync first.`
    );
  }

  return sync;
};
