import { Transaction } from 'sequelize';
import { SyncModel } from '../models/SyncModel';

export type CreateSyncInput = {
  address: string;
  startBlock: number;
  endBlock: number;
  balanceWei: string;
  balanceBlock: number;
};

export class SyncRepository {
  async create(input: CreateSyncInput, transaction?: Transaction): Promise<SyncModel> {
    return SyncModel.create(
      {
        address: input.address,
        startBlock: String(input.startBlock),
        endBlock: String(input.endBlock),
        balanceWei: input.balanceWei,
        balanceBlock: String(input.balanceBlock),
      },
      { transaction }
    );
  }

  /** Every sync recorded for an address, oldest first, used to build `block_ranges`. */
  async findByAddress(address: string): Promise<SyncModel[]> {
    return SyncModel.findAll({
      where: { address },
      order: [['createdAt', 'ASC']],
    });
  }

  /**
   * The most recent balance snapshot. Ordered by `balanceBlock` rather than `createdAt`, because
   * chain state is the correct notion of recency; the server clock can drift or lag the API.
   */
  async findLatestBalance(address: string): Promise<SyncModel | null> {
    return SyncModel.findOne({
      where: { address },
      order: [
        ['balanceBlock', 'DESC'],
        ['createdAt', 'DESC'],
      ],
    });
  }
}
