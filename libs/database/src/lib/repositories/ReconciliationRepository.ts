import { Transaction } from 'sequelize';
import { ReconciliationModel } from '../models/ReconciliationModel';

export type CreateReconciliationInput = {
  address: string;
  syncId: number | null;
  status: string;
  explanation: string;
  actions: unknown[];
  prUrl: string | null;
};

export class ReconciliationRepository {
  /** Writes one audit row per reconciliation run, whatever its outcome. */
  async record(
    input: CreateReconciliationInput,
    transaction?: Transaction,
  ): Promise<ReconciliationModel> {
    return ReconciliationModel.create(
      {
        address: input.address,
        syncId: input.syncId,
        status: input.status,
        explanation: input.explanation,
        actions: input.actions,
        prUrl: input.prUrl,
      },
      { transaction },
    );
  }

  /** Every run recorded for an address, newest first. */
  async findByAddress(address: string): Promise<ReconciliationModel[]> {
    return ReconciliationModel.findAll({
      where: { address },
      order: [['createdAt', 'DESC']],
    });
  }
}
