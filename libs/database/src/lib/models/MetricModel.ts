import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

export type MetricAttributes = {
  id: number;
  instanceId: string;
  timestamp: Date;
  metricName: string;
  statistic: string;
  value: number;
  unit: string;
  createdAt: Date;
  updatedAt: Date;
};

export type MetricCreationAttributes = Optional<MetricAttributes, 'id' | 'createdAt' | 'updatedAt'>;

export class MetricModel extends Model<MetricAttributes, MetricCreationAttributes> implements MetricAttributes {
  declare id: number;
  declare instanceId: string;
  declare timestamp: Date;
  declare metricName: string;
  declare statistic: string;
  declare value: number;
  declare unit: string;
  declare createdAt: Date;
  declare updatedAt: Date;
}

MetricModel.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    instanceId: {
      type: DataTypes.STRING(63),
      allowNull: false,
    },
    timestamp: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    metricName: {
      type: DataTypes.STRING(63),
      allowNull: false,
    },
    statistic: {
      type: DataTypes.STRING(31),
      allowNull: false,
    },
    value: {
      type: DataTypes.DOUBLE,
      allowNull: false,
    },
    unit: {
      type: DataTypes.STRING(31),
      allowNull: false,
    },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    tableName: 'metrics',
    timestamps: true,
    indexes: [
      { fields: ['instanceId'] },
      { fields: ['instanceId', 'metricName', 'statistic', 'timestamp'], name: 'idx_metrics_lookup' },
    ],
  }
);
