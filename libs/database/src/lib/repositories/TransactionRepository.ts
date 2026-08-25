import { Op, Transaction } from 'sequelize';
import { SyncTransactionModel } from '../models/SyncTransactionModel';
import {
  TransactionAttributes,
  TransactionCreationAttributes,
  TransactionModel,
} from '../models/TransactionModel';

export type FindTransactionsOptions = {
  limit?: number;
  offset?: number;
};

/** Every column except the identity and the conflict target, refreshed when a hash reappears. */
const UPDATABLE_COLUMNS: (keyof TransactionAttributes)[] = [
  'blockNumber',
  'timestamp',
  'fromAddress',
  'toAddress',
  'value',
  'gas',
  'gasPrice',
  'gasUsed',
  'nonce',
  'transactionIndex',
  'isError',
  'contractAddress',
  'methodId',
  'functionName',
  'updatedAt',
];

export class TransactionRepository {
  /**
   * Inserts transactions, refreshing any whose hash is already stored.
   *
   * `conflictAttributes` is required because the conflict target is the `hash` unique index
   * rather than the primary key. Callers must deduplicate by hash first: PostgreSQL rejects an
   * `ON CONFLICT DO UPDATE` that touches the same row twice in one statement.
   */
  async upsertMany(
    rows: TransactionCreationAttributes[],
    transaction?: Transaction
  ): Promise<TransactionModel[]> {
    if (rows.length === 0) {
      return [];
    }

    return TransactionModel.bulkCreate(rows, {
      updateOnDuplicate: UPDATABLE_COLUMNS,
      conflictAttributes: ['hash'],
      returning: true,
      transaction,
    });
  }

  async linkToSync(
    syncId: number,
    transactionIds: number[],
    transaction?: Transaction
  ): Promise<void> {
    if (transactionIds.length === 0) {
      return;
    }

    await SyncTransactionModel.bulkCreate(
      transactionIds.map((transactionId) => ({ syncId, transactionId })),
      { ignoreDuplicates: true, transaction }
    );
  }

  /** Matches the address on either side of the transfer, newest first. */
  async findByAddress(
    address: string,
    options: FindTransactionsOptions = {}
  ): Promise<TransactionModel[]> {
    return TransactionModel.findAll({
      where: {
        [Op.or]: [{ fromAddress: address }, { toAddress: address }],
      },
      // Many transactions share a block timestamp, so ordering falls through to position within
      // the block and finally to `id`, keeping `limit`/`offset` paging stable.
      order: [
        ['timestamp', 'DESC'],
        ['blockNumber', 'DESC'],
        ['transactionIndex', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: options.limit,
      offset: options.offset,
    });
  }
}
