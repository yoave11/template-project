import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../config/database';

/**
 * Join table. Block ranges of two syncs can overlap, so a transaction is stored once and linked
 * to every sync that observed it.
 */
export type SyncTransactionAttributes = {
  syncId: number;
  transactionId: number;
};

export class SyncTransactionModel
  extends Model<SyncTransactionAttributes, SyncTransactionAttributes>
  implements SyncTransactionAttributes
{
  declare syncId: number;
  declare transactionId: number;
}

SyncTransactionModel.init(
  {
    syncId: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      allowNull: false,
      references: { model: 'syncs', key: 'id' },
      onDelete: 'CASCADE',
    },
    transactionId: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      allowNull: false,
      references: { model: 'transactions', key: 'id' },
      onDelete: 'CASCADE',
    },
  },
  {
    sequelize,
    tableName: 'sync_transactions',
    timestamps: false,
  }
);
