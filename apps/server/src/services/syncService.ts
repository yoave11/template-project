import {
  sequelize,
  SyncModel,
  SyncRepository,
  TransactionCreationAttributes,
  TransactionRepository,
} from '@bismarck/database';
import {
  EtherscanClient,
  EtherscanTransaction,
  normalizeAddress,
} from '@bismarck/ethereum';

const syncRepository = new SyncRepository();
const transactionRepository = new TransactionRepository();

export type StartSyncInput = {
  address: string;
  startBlock: number;
  endBlock: number;
};

/** Etherscan sends every field as a string, and an absent value as an empty string. */
const toNullableString = (value: string): string | null => value || null;

const toTransactionRow = (
  transaction: EtherscanTransaction
): TransactionCreationAttributes => ({
  hash: transaction.hash,
  blockNumber: transaction.blockNumber,
  timestamp: new Date(Number(transaction.timeStamp) * 1000),
  fromAddress: normalizeAddress(transaction.from),
  // Contract-creation transactions carry an empty `to`.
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
 * Required, not an optimisation: pagination walks block boundaries and can return a block twice,
 * and PostgreSQL rejects an `ON CONFLICT DO UPDATE` that affects the same row twice in one
 * statement.
 */
const dedupeByHash = (
  transactions: EtherscanTransaction[]
): EtherscanTransaction[] => {
  const byHash = new Map<string, EtherscanTransaction>();
  transactions.forEach((transaction) => byHash.set(transaction.hash, transaction));

  return [...byHash.values()];
};

/**
 * Fetches and persists one sync. Runs inline, so the response is only sent once the write has
 * committed. Everything happens in a single database transaction, so a failure leaves no partial
 * sync behind.
 *
 * The balance is read at chain head — Etherscan's `action=balance` accepts only `tag=latest` —
 * so `balanceBlock` records the block it actually belongs to, which is not `endBlock`.
 */
export const startSync = async (
  client: EtherscanClient,
  input: StartSyncInput
): Promise<SyncModel> => {
  const address = normalizeAddress(input.address);

  // Two concurrent calls, then the paginating one. Three at once sits exactly on the free tier's
  // 3-requests-per-second limit, which made syncs fail intermittently.
  const [balanceWei, balanceBlock] = await Promise.all([
    client.fetchBalance(address),
    client.fetchBlockNumber(),
  ]);

  const fetched = await client.fetchNormalTransactions(
    address,
    input.startBlock,
    input.endBlock
  );

  const rows = dedupeByHash(fetched).map(toTransactionRow);

  return sequelize.transaction(async (dbTransaction) => {
    const sync = await syncRepository.create(
      {
        address,
        startBlock: input.startBlock,
        endBlock: input.endBlock,
        balanceWei,
        balanceBlock,
      },
      dbTransaction
    );

    const stored = await transactionRepository.upsertMany(rows, dbTransaction);

    await transactionRepository.linkToSync(
      sync.id,
      stored.map((transaction) => transaction.id),
      dbTransaction
    );

    return sync;
  });
};
