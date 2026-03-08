import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

export type ResourceAttributes = {
  resourceId: string;
  instanceId: string;
  typeName: string;
  region: string;
  monthlyCost: number;
  availabilityZone: string | null;
  cpuArchitecture: string | null;
  ebsOptimized: boolean;
  instanceLifecycle: string | null;
  instanceType: string | null;
  maximumBandwidthInMbps: number | null;
  memorySizeInMib: number | null;
  networkBandwidth: string | null;
  platformDetails: string | null;
  publicDnsName: string | null;
  state: string;
  tenancy: string | null;
  vcpus: number | null;
  vpcId: string | null;
  creationTime: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ResourceCreationAttributes = Optional<ResourceAttributes, 'createdAt' | 'updatedAt' | 'availabilityZone' | 'cpuArchitecture' | 'instanceLifecycle' | 'instanceType' | 'maximumBandwidthInMbps' | 'memorySizeInMib' | 'networkBandwidth' | 'platformDetails' | 'publicDnsName' | 'tenancy' | 'vcpus' | 'vpcId' | 'creationTime'>;

export class ResourceModel extends Model<ResourceAttributes, ResourceCreationAttributes> implements ResourceAttributes {
  declare resourceId: string;
  declare instanceId: string;
  declare typeName: string;
  declare region: string;
  declare monthlyCost: number;
  declare availabilityZone: string | null;
  declare cpuArchitecture: string | null;
  declare ebsOptimized: boolean;
  declare instanceLifecycle: string | null;
  declare instanceType: string | null;
  declare maximumBandwidthInMbps: number | null;
  declare memorySizeInMib: number | null;
  declare networkBandwidth: string | null;
  declare platformDetails: string | null;
  declare publicDnsName: string | null;
  declare state: string;
  declare tenancy: string | null;
  declare vcpus: number | null;
  declare vpcId: string | null;
  declare creationTime: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

ResourceModel.init(
  {
    resourceId: {
      type: DataTypes.STRING(255),
      primaryKey: true,
      allowNull: false,
    },
    instanceId: {
      type: DataTypes.STRING(63),
      allowNull: false,
      unique: true,
    },
    typeName: {
      type: DataTypes.STRING(63),
      allowNull: false,
    },
    region: {
      type: DataTypes.STRING(63),
      allowNull: false,
    },
    monthlyCost: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0,
    },
    availabilityZone: {
      type: DataTypes.STRING(63),
      allowNull: true,
    },
    cpuArchitecture: {
      type: DataTypes.STRING(63),
      allowNull: true,
    },
    ebsOptimized: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    instanceLifecycle: {
      type: DataTypes.STRING(63),
      allowNull: true,
    },
    instanceType: {
      type: DataTypes.STRING(63),
      allowNull: true,
    },
    maximumBandwidthInMbps: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    memorySizeInMib: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    networkBandwidth: {
      type: DataTypes.STRING(63),
      allowNull: true,
    },
    platformDetails: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    publicDnsName: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    state: {
      type: DataTypes.STRING(31),
      allowNull: false,
    },
    tenancy: {
      type: DataTypes.STRING(63),
      allowNull: true,
    },
    vcpus: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    vpcId: {
      type: DataTypes.STRING(63),
      allowNull: true,
    },
    creationTime: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    tableName: 'resources',
    timestamps: true,
  }
);
