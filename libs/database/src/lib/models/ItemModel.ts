import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

export interface ItemAttributes {
  id: number;
  name: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ItemCreationAttributes = Optional<ItemAttributes, 'id' | 'createdAt' | 'updatedAt' | 'description'>;

export class ItemModel extends Model<ItemAttributes, ItemCreationAttributes> implements ItemAttributes {
  declare id: number;
  declare name: string;
  declare description: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

ItemModel.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    name: {
      type: DataTypes.STRING(255),
      allowNull: false,
      validate: {
        notEmpty: { msg: 'Name cannot be empty' },
      },
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    tableName: 'items',
    timestamps: true,
  }
);
