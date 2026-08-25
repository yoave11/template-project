import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

/**
 * One row per on-chain transaction, shared by every sync and wallet that observed it.
 *
 * `from` and `to` are SQL reserved words, hence `fromAddress` and `toAddress`. They are mapped
 * back to `from` and `to` when serialised to JSON.
 */
export type TransactionAttributes = {
  id: number;
  hash: string;
  blockNumber: string;
  timestamp: Date;
  fromAddress: string;
  /** Null for contract-creation transactions, where Etherscan returns an empty `to`. */
  toAddress: string | null;
  /** Wei. `NUMERIC(78,0)` covers uint256, and is returned as a string. */
  value: string;
  gas: string | null;
  gasPrice: string | null;
  gasUsed: string | null;
  nonce: string | null;
  transactionIndex: number | null;
  isError: boolean;
  contractAddress: string | null;
  methodId: string | null;
  functionName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type TransactionCreationAttributes = Optional<
  TransactionAttributes,
  | 'id'
  | 'createdAt'
  | 'updatedAt'
  | 'toAddress'
  | 'gas'
  | 'gasPrice'
  | 'gasUsed'
  | 'nonce'
  | 'transactionIndex'
  | 'isError'
  | 'contractAddress'
  | 'methodId'
  | 'functionName'
>;

export class TransactionModel
  extends Model<TransactionAttributes, TransactionCreationAttributes>
  implements TransactionAttributes
{
  declare id: number;
  declare hash: string;
  declare blockNumber: string;
  declare timestamp: Date;
  declare fromAddress: string;
  declare toAddress: string | null;
  declare value: string;
  declare gas: string | null;
  declare gasPrice: string | null;
  declare gasUsed: string | null;
  declare nonce: string | null;
  declare transactionIndex: number | null;
  declare isError: boolean;
  declare contractAddress: string | null;
  declare methodId: string | null;
  declare functionName: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

TransactionModel.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    hash: {
      type: DataTypes.STRING(66),
      allowNull: false,
      unique: true,
    },
    blockNumber: {
      type: DataTypes.BIGINT,
      allowNull: false,
    },
    timestamp: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    fromAddress: {
      type: DataTypes.STRING(42),
      allowNull: false,
    },
    toAddress: {
      type: DataTypes.STRING(42),
      allowNull: true,
    },
    value: {
      type: DataTypes.DECIMAL(78, 0),
      allowNull: false,
    },
    gas: {
      type: DataTypes.DECIMAL(78, 0),
      allowNull: true,
    },
    gasPrice: {
      type: DataTypes.DECIMAL(78, 0),
      allowNull: true,
    },
    gasUsed: {
      type: DataTypes.DECIMAL(78, 0),
      allowNull: true,
    },
    nonce: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },
    transactionIndex: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    isError: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    contractAddress: {
      type: DataTypes.STRING(42),
      allowNull: true,
    },
    methodId: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    functionName: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    tableName: 'transactions',
    timestamps: true,
    indexes: [
      { unique: true, fields: ['hash'] },
      { fields: ['fromAddress'] },
      { fields: ['toAddress'] },
      { fields: ['blockNumber'] },
    ],
  }
);
