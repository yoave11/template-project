import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

/**
 * Audit trail for reconciliation runs.
 *
 * Reconciliation mutates rows in `transactions`, so a record of every run is the difference
 * between a repair and an unexplained change to stored data.
 *
 * `actions` is typed `unknown[]` rather than the reconciliation library's `AppliedAction[]`
 * deliberately: this library must not depend on `@bismarck/reconciliation`, which depends on it.
 * Callers narrow the value.
 */
export type ReconciliationAttributes = {
  id: number;
  address: string;
  /** Nullable so that deleting a sync does not erase the record of what we changed. */
  syncId: number | null;
  status: string;
  explanation: string;
  actions: unknown[];
  prUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ReconciliationCreationAttributes = Optional<
  ReconciliationAttributes,
  'id' | 'actions' | 'prUrl' | 'createdAt' | 'updatedAt'
>;

export class ReconciliationModel
  extends Model<ReconciliationAttributes, ReconciliationCreationAttributes>
  implements ReconciliationAttributes
{
  declare id: number;
  declare address: string;
  declare syncId: number | null;
  declare status: string;
  declare explanation: string;
  declare actions: unknown[];
  declare prUrl: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

ReconciliationModel.init(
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
    syncId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    status: {
      type: DataTypes.STRING(32),
      allowNull: false,
    },
    explanation: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    actions: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [],
    },
    prUrl: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    tableName: 'reconciliations',
    timestamps: true,
    // The address index is declared in the migration, which owns the schema. Declaring it here
    // too would make `sequelize.sync()` (development only) create a second, identical index.
  },
);
