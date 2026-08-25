import { SyncModel } from './SyncModel';
import { SyncTransactionModel } from './SyncTransactionModel';
import { TransactionModel } from './TransactionModel';

let applied = false;

/**
 * Wires the many-to-many relation between syncs and transactions.
 *
 * Called from the library entry point. Guarded because Sequelize throws when the same
 * association is defined twice, which happens if a test re-imports the module.
 */
export const applyAssociations = (): void => {
  if (applied) {
    return;
  }

  SyncModel.belongsToMany(TransactionModel, {
    through: SyncTransactionModel,
    foreignKey: 'syncId',
    otherKey: 'transactionId',
    as: 'transactions',
  });

  TransactionModel.belongsToMany(SyncModel, {
    through: SyncTransactionModel,
    foreignKey: 'transactionId',
    otherKey: 'syncId',
    as: 'syncs',
  });

  applied = true;
};
