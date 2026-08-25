import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

/**
 * `BIGINT` and `NUMERIC` are returned as strings by the `pg` driver, and are declared as such so
 * that wei-scale values never pass through a JavaScript `number`.
 */
export type SyncAttributes = {
  id: number;
  address: string;
  startBlock: string;
  endBlock: string;
  /** Balance in wei at `balanceBlock`, NOT at `endBlock`. */
  balanceWei: string;
  /**
   * Chain head at the moment of the sync. Etherscan's `action=balance` accepts only
   * `tag=latest`, so a balance never corresponds to the requested `endBlock`.
   */
  balanceBlock: string;
  createdAt: Date;
  updatedAt: Date;
};

export type SyncCreationAttributes = Optional<
  SyncAttributes,
  'id' | 'createdAt' | 'updatedAt'
>;

export class SyncModel
  extends Model<SyncAttributes, SyncCreationAttributes>
  implements SyncAttributes
{
  declare id: number;
  declare address: string;
  declare startBlock: string;
  declare endBlock: string;
  declare balanceWei: string;
  declare balanceBlock: string;
  declare createdAt: Date;
  declare updatedAt: Date;
}

SyncModel.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    address: {
      type: DataTypes.STRING(42),
      allowNull: false,
    },
    startBlock: {
      type: DataTypes.BIGINT,
      allowNull: false,
    },
    endBlock: {
      type: DataTypes.BIGINT,
      allowNull: false,
    },
    balanceWei: {
      type: DataTypes.DECIMAL(78, 0),
      allowNull: false,
    },
    balanceBlock: {
      type: DataTypes.BIGINT,
      allowNull: false,
    },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    tableName: 'syncs',
    timestamps: true,
    indexes: [{ fields: ['address'] }],
  }
);
