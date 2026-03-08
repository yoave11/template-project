# AWS CPU Usage API Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a REST API that ingests EC2 resource and metric CSV data into PostgreSQL and serves average CPU utilization queries by ARN and time range.

**Architecture:** Two Sequelize models (Resource, Metric) in the existing `@bismarck/database` lib with a foreign key from Metric to Resource via `instanceId`. A new `csv-loader` app ingests CSVs into the DB. The existing `server` app gets a new `/api/v1/cpu-usage` endpoint that queries only `Average` statistic rows for `CPUUtilization` metrics, filtering by ARN and time range.

**Tech Stack:** TypeScript, Sequelize 6, PostgreSQL, Express, csv-parse, Zod, Nx

---

## Data Analysis Summary

### resources.csv (314 rows)
| Column | Type | Notes |
|--------|------|-------|
| type_name | string | Always `AWSEC2Instance` |
| resource_id | string | ARN, e.g. `arn:aws:ec2:us-east-1:727513420129:instance/i-0bf08aba9fb4ec7ac` |
| region | string | `us-east-1`, `us-east-2`, `eu-central-1`, `ap-northeast-1` |
| monthly_cost | float | e.g. `0.1`, `7.77` |
| attributes | JSON | Contains: `arn`, `availability_zone`, `cpu_architecture`, `ebs_optimized`, `instance_id`, `instance_lifecycle`, `instance_type`, `maximum_bandwidth_in_mbps`, `memory_size_in_mib`, `network_bandwidth`, `platform_details`, `public_dns_name`, `state`, `tenancy`, `vcpus`, `vpc_id` |
| creation_time | timestamp | e.g. `2023-11-15 10:39:51.000` (can be empty) |

**States:** terminated (210), running (102), pending (2)

### metrics.csv (622,800 rows)
| Column | Type | Notes |
|--------|------|-------|
| timestamp | datetime | e.g. `2024-11-07 01:22:00.000` |
| metric_name | string | `CPUUtilization`, `NetworkIn`, `NetworkOut` |
| statistic | string | `Average`, `Maximum`, `Minimum`, `SampleCount`, `Sum` |
| value | float | The metric value |
| unit | string | `Percent` or `Bytes` |
| dimensions | JSON | `{ "InstanceId": "i-031a741f6c31e9a67" }` |

**Key insight:** Only `CPUUtilization` + `Average` statistic rows are relevant for the API (41,380 rows out of 622,800).

**Instance ID mapping:** Metrics reference `instanceId` (e.g. `i-031a741f6c31e9a67`). Resources have the same `instanceId` inside `attributes.instance_id`. The ARN in resources contains the instanceId as suffix. 26 of 31 metric instanceIds exist in resources; 5 are orphaned.

---

## Database Schema Design

### Table: `resources`
```sql
CREATE TABLE IF NOT EXISTS "resources" (
  "resourceId" VARCHAR(255) PRIMARY KEY,           -- ARN from resource_id column
  "instanceId" VARCHAR(63) NOT NULL UNIQUE,         -- extracted from attributes.instance_id
  "typeName" VARCHAR(63) NOT NULL,                  -- type_name
  "region" VARCHAR(63) NOT NULL,                    -- region
  "monthlyCost" DECIMAL(10,2) NOT NULL DEFAULT 0,   -- monthly_cost
  "availabilityZone" VARCHAR(63),                   -- attributes.availability_zone
  "cpuArchitecture" VARCHAR(63),                    -- attributes.cpu_architecture
  "ebsOptimized" BOOLEAN NOT NULL DEFAULT false,    -- attributes.ebs_optimized
  "instanceLifecycle" VARCHAR(63),                  -- attributes.instance_lifecycle
  "instanceType" VARCHAR(63),                       -- attributes.instance_type
  "maximumBandwidthInMbps" INTEGER,                 -- attributes.maximum_bandwidth_in_mbps
  "memorySizeInMib" INTEGER,                        -- attributes.memory_size_in_mib
  "networkBandwidth" VARCHAR(63),                   -- attributes.network_bandwidth
  "platformDetails" VARCHAR(255),                   -- attributes.platform_details
  "publicDnsName" VARCHAR(255),                     -- attributes.public_dns_name
  "state" VARCHAR(31) NOT NULL,                     -- attributes.state
  "tenancy" VARCHAR(63),                            -- attributes.tenancy
  "vcpus" INTEGER,                                  -- attributes.vcpus
  "vpcId" VARCHAR(63),                              -- attributes.vpc_id
  "creationTime" TIMESTAMPTZ,                       -- creation_time
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX "idx_resources_instanceId" ON "resources" ("instanceId");
CREATE INDEX "idx_resources_state" ON "resources" ("state");
```

### Table: `metrics`
```sql
CREATE TABLE IF NOT EXISTS "metrics" (
  "id" SERIAL PRIMARY KEY,
  "instanceId" VARCHAR(63) NOT NULL,                -- extracted from dimensions.InstanceId
  "timestamp" TIMESTAMPTZ NOT NULL,                 -- timestamp column
  "metricName" VARCHAR(63) NOT NULL,                -- metric_name
  "statistic" VARCHAR(31) NOT NULL,                 -- statistic
  "value" DOUBLE PRECISION NOT NULL,                -- value
  "unit" VARCHAR(31) NOT NULL,                      -- unit
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX "idx_metrics_instanceId" ON "metrics" ("instanceId");
CREATE INDEX "idx_metrics_lookup" ON "metrics" ("instanceId", "metricName", "statistic", "timestamp");
```

**Design decisions:**
- Orphaned metrics (5 instanceIds not in resources) are filtered out during CSV ingestion and not inserted.
- The composite index on `metrics` covers the exact query pattern: filter by instanceId + metricName + statistic + timestamp range.
- `resources.instanceId` has a UNIQUE constraint since each instance ID maps to exactly one ARN.

---

## Task 1: Create Resource Model and Migration

**Files:**
- Create: `libs/database/src/lib/models/ResourceModel.ts`
- Modify: `libs/database/src/lib/models/index.ts`
- Modify: `libs/database/src/lib/types/index.ts`

**Step 1: Create ResourceModel.ts**

```typescript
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
```

**Step 2: Update models/index.ts**

```typescript
export { ItemModel } from './ItemModel';
export type { ItemAttributes, ItemCreationAttributes } from './ItemModel';
export { ResourceModel } from './ResourceModel';
export type { ResourceAttributes, ResourceCreationAttributes } from './ResourceModel';
```

**Step 3: Update types/index.ts**

```typescript
export type { ItemAttributes, ItemCreationAttributes } from '../models/ItemModel';
export type { ResourceAttributes, ResourceCreationAttributes } from '../models/ResourceModel';
```

**Step 4: Commit**

```bash
git add libs/database/src/lib/models/ResourceModel.ts libs/database/src/lib/models/index.ts libs/database/src/lib/types/index.ts
git commit -m "feat: add ResourceModel for EC2 instances"
```

---

## Task 2: Create Metric Model

**Files:**
- Create: `libs/database/src/lib/models/MetricModel.ts`
- Modify: `libs/database/src/lib/models/index.ts`
- Modify: `libs/database/src/lib/types/index.ts`

**Step 1: Create MetricModel.ts**

```typescript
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
```

**Step 2: Update models/index.ts** — add MetricModel exports:

```typescript
export { ItemModel } from './ItemModel';
export type { ItemAttributes, ItemCreationAttributes } from './ItemModel';
export { ResourceModel } from './ResourceModel';
export type { ResourceAttributes, ResourceCreationAttributes } from './ResourceModel';
export { MetricModel } from './MetricModel';
export type { MetricAttributes, MetricCreationAttributes } from './MetricModel';
```

**Step 3: Update types/index.ts** — add MetricModel types:

```typescript
export type { ItemAttributes, ItemCreationAttributes } from '../models/ItemModel';
export type { ResourceAttributes, ResourceCreationAttributes } from '../models/ResourceModel';
export type { MetricAttributes, MetricCreationAttributes } from '../models/MetricModel';
```

**Step 4: Commit**

```bash
git add libs/database/src/lib/models/MetricModel.ts libs/database/src/lib/models/index.ts libs/database/src/lib/types/index.ts
git commit -m "feat: add MetricModel for time-series EC2 metrics"
```

---

## Task 3: Create Migration for Resources and Metrics Tables

**Files:**
- Create: `libs/database/migrations/20260308000001-create-resources-table.js`
- Create: `libs/database/migrations/20260308000002-create-metrics-table.js`

**Step 1: Create resources migration**

```javascript
'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "resources" (
        "resourceId" VARCHAR(255) PRIMARY KEY,
        "instanceId" VARCHAR(63) NOT NULL UNIQUE,
        "typeName" VARCHAR(63) NOT NULL,
        "region" VARCHAR(63) NOT NULL,
        "monthlyCost" DECIMAL(10,2) NOT NULL DEFAULT 0,
        "availabilityZone" VARCHAR(63),
        "cpuArchitecture" VARCHAR(63),
        "ebsOptimized" BOOLEAN NOT NULL DEFAULT false,
        "instanceLifecycle" VARCHAR(63),
        "instanceType" VARCHAR(63),
        "maximumBandwidthInMbps" INTEGER,
        "memorySizeInMib" INTEGER,
        "networkBandwidth" VARCHAR(63),
        "platformDetails" VARCHAR(255),
        "publicDnsName" VARCHAR(255),
        "state" VARCHAR(31) NOT NULL,
        "tenancy" VARCHAR(63),
        "vcpus" INTEGER,
        "vpcId" VARCHAR(63),
        "creationTime" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_resources_instanceId" ON "resources" ("instanceId");
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_resources_state" ON "resources" ("state");
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS "resources";`);
  },
};
```

**Step 2: Create metrics migration**

```javascript
'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "metrics" (
        "id" SERIAL PRIMARY KEY,
        "instanceId" VARCHAR(63) NOT NULL,
        "timestamp" TIMESTAMPTZ NOT NULL,
        "metricName" VARCHAR(63) NOT NULL,
        "statistic" VARCHAR(31) NOT NULL,
        "value" DOUBLE PRECISION NOT NULL,
        "unit" VARCHAR(31) NOT NULL,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_metrics_instanceId" ON "metrics" ("instanceId");
    `);
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS "idx_metrics_lookup" ON "metrics" ("instanceId", "metricName", "statistic", "timestamp");
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS "metrics";`);
  },
};
```

**Step 3: Commit**

```bash
git add libs/database/migrations/20260308000001-create-resources-table.js libs/database/migrations/20260308000002-create-metrics-table.js
git commit -m "feat: add migrations for resources and metrics tables"
```

---

## Task 4: Create Repositories

**Files:**
- Create: `libs/database/src/lib/repositories/ResourceRepository.ts`
- Create: `libs/database/src/lib/repositories/MetricRepository.ts`
- Modify: `libs/database/src/lib/repositories/index.ts`

**Step 1: Create ResourceRepository.ts**

```typescript
import { ResourceModel, ResourceCreationAttributes } from '../models/ResourceModel';

export class ResourceRepository {
  async findAll(): Promise<ResourceModel[]> {
    return ResourceModel.findAll();
  }

  async findByResourceId(resourceId: string): Promise<ResourceModel | null> {
    return ResourceModel.findByPk(resourceId);
  }

  async findByInstanceId(instanceId: string): Promise<ResourceModel | null> {
    return ResourceModel.findOne({ where: { instanceId } });
  }

  async findRunningInstanceIds(): Promise<string[]> {
    const resources = await ResourceModel.findAll({
      where: { state: 'running' },
      attributes: ['instanceId'],
    });
    return resources.map((r) => r.instanceId);
  }

  async bulkCreate(data: ResourceCreationAttributes[]): Promise<ResourceModel[]> {
    return ResourceModel.bulkCreate(data, { ignoreDuplicates: true });
  }
}

export const resourceRepository = new ResourceRepository();
```

**Step 2: Create MetricRepository.ts**

```typescript
import { Op } from 'sequelize';
import { sequelize } from '../config/database';
import { MetricModel, MetricCreationAttributes } from '../models/MetricModel';

export type CpuUsageQuery = {
  instanceIds: string[];
  start?: Date;
  end?: Date;
};

export class MetricRepository {
  async getAverageCpuUsage(query: CpuUsageQuery): Promise<number | null> {
    const where: Record<string, unknown> = {
      metricName: 'CPUUtilization',
      statistic: 'Average',
      instanceId: { [Op.in]: query.instanceIds },
    };

    if (query.start || query.end) {
      const timestampFilter: Record<symbol, Date> = {};
      if (query.start) timestampFilter[Op.gte] = query.start;
      if (query.end) timestampFilter[Op.lte] = query.end;
      where['timestamp'] = timestampFilter;
    }

    const result = await MetricModel.findOne({
      attributes: [[sequelize.fn('AVG', sequelize.col('value')), 'avgValue']],
      where,
      raw: true,
    });

    const avgValue = (result as unknown as { avgValue: string | null })?.avgValue;
    return avgValue !== null ? parseFloat(avgValue) : null;
  }

  async bulkCreate(data: MetricCreationAttributes[]): Promise<void> {
    await MetricModel.bulkCreate(data, { ignoreDuplicates: true });
  }
}

export const metricRepository = new MetricRepository();
```

**Step 3: Update repositories/index.ts**

```typescript
export { ItemRepository, itemRepository } from './ItemRepository';
export { ResourceRepository, resourceRepository } from './ResourceRepository';
export { MetricRepository, metricRepository } from './MetricRepository';
export type { CpuUsageQuery } from './MetricRepository';
```

**Step 4: Commit**

```bash
git add libs/database/src/lib/repositories/ResourceRepository.ts libs/database/src/lib/repositories/MetricRepository.ts libs/database/src/lib/repositories/index.ts
git commit -m "feat: add Resource and Metric repositories"
```

---

## Task 5: Create the CSV Loader App

**Files:**
- Create: `apps/csv-loader/src/index.ts`
- Create: `apps/csv-loader/project.json`
- Create: `apps/csv-loader/tsconfig.json`
- Create: `apps/csv-loader/tsconfig.app.json`
- Modify: `tsconfig.base.json` (no change needed — already has @bismarck/database path)

**Step 1: Install csv-parse dependency**

```bash
pnpm add csv-parse
```

**Step 2: Create apps/csv-loader/project.json**

```json
{
  "name": "csv-loader",
  "$schema": "../../node_modules/nx/schemas/project-schema.json",
  "sourceRoot": "apps/csv-loader/src",
  "projectType": "application",
  "targets": {
    "build": {
      "executor": "@nx/esbuild:esbuild",
      "outputs": ["{options.outputPath}"],
      "options": {
        "outputPath": "dist/apps/csv-loader",
        "main": "apps/csv-loader/src/index.ts",
        "tsConfig": "apps/csv-loader/tsconfig.app.json",
        "platform": "node",
        "format": ["cjs"],
        "generatePackageJson": true,
        "esbuildOptions": {
          "sourcemap": true,
          "outExtension": { ".js": ".js" }
        }
      }
    },
    "run": {
      "executor": "nx:run-commands",
      "options": {
        "command": "ts-node -r tsconfig-paths/register apps/csv-loader/src/index.ts",
        "cwd": "."
      }
    }
  },
  "tags": ["type:application", "scope:csv-loader"]
}
```

**Step 3: Create apps/csv-loader/tsconfig.json**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {},
  "files": [],
  "include": [],
  "references": [
    { "path": "./tsconfig.app.json" }
  ]
}
```

**Step 4: Create apps/csv-loader/tsconfig.app.json**

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "outDir": "../../dist/out-tsc",
    "module": "commonjs",
    "types": ["node"]
  },
  "exclude": ["jest.config.ts", "src/**/*.spec.ts", "src/**/*.test.ts"],
  "include": ["src/**/*.ts"]
}
```

**Step 5: Create apps/csv-loader/src/index.ts**

This is the main CSV loader. It:
1. Reads `resources.csv`, parses JSON attributes, and bulk-inserts into the `resources` table.
2. Reads `metrics.csv`, extracts `instanceId` from dimensions JSON, and bulk-inserts into the `metrics` table in batches of 5,000.
3. Accepts CSV file paths as CLI arguments or defaults to `.context/attachments/` paths.

```typescript
import * as dotenv from 'dotenv';
dotenv.config();

import * as fs from 'fs';
import * as path from 'path';
import { parse } from 'csv-parse';
import { initializeDatabase, ResourceModel, MetricModel, sequelize } from '@bismarck/database';
import { ResourceCreationAttributes } from '@bismarck/database';
import { MetricCreationAttributes } from '@bismarck/database';

const BATCH_SIZE = 5000;

const parseCsvFile = <T>(filePath: string): Promise<T[]> => {
  return new Promise((resolve, reject) => {
    const records: T[] = [];
    const parser = fs.createReadStream(filePath).pipe(
      parse({
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
        relax_quotes: true,
      })
    );
    parser.on('data', (record: T) => records.push(record));
    parser.on('end', () => resolve(records));
    parser.on('error', (err: Error) => reject(err));
  });
};

type RawResource = {
  type_name: string;
  resource_id: string;
  region: string;
  monthly_cost: string;
  attributes: string;
  creation_time: string;
};

type RawMetric = {
  timestamp: string;
  metric_name: string;
  statistic: string;
  value: string;
  unit: string;
  dimensions: string;
};

const loadResources = async (filePath: string): Promise<void> => {
  console.log(`Loading resources from ${filePath}...`);
  const rawRows = await parseCsvFile<RawResource>(filePath);
  console.log(`Parsed ${rawRows.length} resource rows`);

  const resources: ResourceCreationAttributes[] = rawRows.map((row) => {
    const attrs = JSON.parse(row.attributes);
    return {
      resourceId: row.resource_id,
      instanceId: attrs.instance_id,
      typeName: row.type_name,
      region: row.region,
      monthlyCost: parseFloat(row.monthly_cost),
      availabilityZone: attrs.availability_zone || null,
      cpuArchitecture: attrs.cpu_architecture || null,
      ebsOptimized: attrs.ebs_optimized ?? false,
      instanceLifecycle: attrs.instance_lifecycle || null,
      instanceType: attrs.instance_type || null,
      maximumBandwidthInMbps: attrs.maximum_bandwidth_in_mbps ?? null,
      memorySizeInMib: attrs.memory_size_in_mib ?? null,
      networkBandwidth: attrs.network_bandwidth || null,
      platformDetails: attrs.platform_details || null,
      publicDnsName: attrs.public_dns_name || null,
      state: attrs.state,
      tenancy: attrs.tenancy || null,
      vcpus: attrs.vcpus ?? null,
      vpcId: attrs.vpc_id || null,
      creationTime: row.creation_time ? new Date(row.creation_time) : null,
    };
  });

  await ResourceModel.bulkCreate(resources, { ignoreDuplicates: true });
  console.log(`Loaded ${resources.length} resources`);
};

const loadMetrics = async (filePath: string): Promise<void> => {
  console.log(`Loading metrics from ${filePath}...`);

  // Build set of valid instanceIds from resources table
  const resources = await ResourceModel.findAll({ attributes: ['instanceId'] });
  const validInstanceIds = new Set(resources.map((r) => r.instanceId));
  console.log(`Found ${validInstanceIds.size} valid instance IDs in resources`);

  let batch: MetricCreationAttributes[] = [];
  let totalLoaded = 0;
  let totalSkipped = 0;

  const processStream = (): Promise<void> => {
    return new Promise((resolve, reject) => {
      const parser = fs.createReadStream(filePath).pipe(
        parse({
          columns: true,
          skip_empty_lines: true,
          trim: true,
          relax_column_count: true,
          relax_quotes: true,
        })
      );

      parser.on('data', async (row: RawMetric) => {
        const dims = JSON.parse(row.dimensions);
        const instanceId = dims.InstanceId;

        if (!validInstanceIds.has(instanceId)) {
          totalSkipped++;
          return;
        }

        batch.push({
          instanceId,
          timestamp: new Date(row.timestamp),
          metricName: row.metric_name,
          statistic: row.statistic,
          value: parseFloat(row.value),
          unit: row.unit,
        });

        if (batch.length >= BATCH_SIZE) {
          parser.pause();
          const toInsert = batch;
          batch = [];
          try {
            await MetricModel.bulkCreate(toInsert);
            totalLoaded += toInsert.length;
            if (totalLoaded % 50000 === 0) {
              console.log(`  Loaded ${totalLoaded} metrics...`);
            }
            parser.resume();
          } catch (err) {
            reject(err);
          }
        }
      });

      parser.on('end', async () => {
        if (batch.length > 0) {
          await MetricModel.bulkCreate(batch);
          totalLoaded += batch.length;
        }
        resolve();
      });

      parser.on('error', (err: Error) => reject(err));
    });
  };

  await processStream();
  console.log(`Loaded ${totalLoaded} total metrics (skipped ${totalSkipped} orphaned)`);
};

const main = async (): Promise<void> => {
  const resourcesPath = process.argv[2] || path.resolve(__dirname, '../../../.context/attachments/resources.csv');
  const metricsPath = process.argv[3] || path.resolve(__dirname, '../../../.context/attachments/metrics.csv');

  if (!fs.existsSync(resourcesPath)) {
    console.error(`Resources file not found: ${resourcesPath}`);
    process.exit(1);
  }
  if (!fs.existsSync(metricsPath)) {
    console.error(`Metrics file not found: ${metricsPath}`);
    process.exit(1);
  }

  await initializeDatabase();

  await loadResources(resourcesPath);
  await loadMetrics(metricsPath);

  await sequelize.close();
  console.log('CSV loading complete.');
};

main().catch((error) => {
  console.error('CSV loader failed:', error);
  process.exit(1);
});
```

**Step 6: Add script to package.json**

Add to `scripts` section:
```json
"csv:load": "nx run csv-loader:run"
```

**Step 7: Commit**

```bash
git add apps/csv-loader/ package.json
git commit -m "feat: add csv-loader app for ingesting resources and metrics CSVs"
```

---

## Task 6: Add CPU Usage Endpoint to Server

**Files:**
- Create: `apps/server/src/routes/cpuUsage.ts`
- Create: `apps/server/src/services/cpuUsageService.ts`
- Create: `apps/server/src/schemas/cpuUsageSchemas.ts`
- Modify: `apps/server/src/server.ts`

**Step 1: Create apps/server/src/schemas/cpuUsageSchemas.ts**

```typescript
import { z } from 'zod';

export const cpuUsageQuerySchema = z.object({
  arn: z.string().optional(),
  start: z.string().datetime({ offset: true }).optional(),
  end: z.string().datetime({ offset: true }).optional(),
});

export type CpuUsageQueryInput = z.infer<typeof cpuUsageQuerySchema>;
```

**Step 2: Create apps/server/src/services/cpuUsageService.ts**

This service:
- If `arn` is provided: looks up the resource by ARN to get instanceId, then queries metrics for that instanceId.
- If `arn` is NOT provided: gets all running instance IDs from resources, then queries metrics across all of them.
- Only queries `CPUUtilization` metrics with `Average` statistic.

```typescript
import { resourceRepository, metricRepository } from '@bismarck/database';

export type CpuUsageParams = {
  arn?: string;
  start?: string;
  end?: string;
};

export const getAverageCpuUsage = async (params: CpuUsageParams): Promise<number | null> => {
  let instanceIds: string[];

  if (params.arn) {
    const resource = await resourceRepository.findByResourceId(params.arn);
    if (!resource) {
      return null;
    }
    instanceIds = [resource.instanceId];
  } else {
    instanceIds = await resourceRepository.findRunningInstanceIds();
    if (instanceIds.length === 0) {
      return null;
    }
  }

  return metricRepository.getAverageCpuUsage({
    instanceIds,
    start: params.start ? new Date(params.start) : undefined,
    end: params.end ? new Date(params.end) : undefined,
  });
};
```

**Step 3: Create apps/server/src/routes/cpuUsage.ts**

```typescript
import { Router, Request, Response } from 'express';
import { cpuUsageQuerySchema } from '../schemas/cpuUsageSchemas';
import { getAverageCpuUsage } from '../services/cpuUsageService';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const parsed = cpuUsageQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.errors });
      return;
    }

    const { arn, start, end } = parsed.data;
    const averageCpu = await getAverageCpuUsage({ arn, start, end });

    if (averageCpu === null) {
      res.status(404).json({ error: 'No data found for the given parameters' });
      return;
    }

    res.json({ average_cpu_utilization: averageCpu });
  } catch (error) {
    console.error('Error fetching CPU usage:', error);
    res.status(500).json({ error: 'Failed to fetch CPU usage' });
  }
});

export const cpuUsageRoutes = router;
```

**Step 4: Modify apps/server/src/server.ts** — mount the new route

```typescript
import express, { Express } from 'express';
import cors from 'cors';
import { itemRoutes } from './routes/items';
import { cpuUsageRoutes } from './routes/cpuUsage';

export const createApp = (): Express => {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
  });

  app.use('/items', itemRoutes);
  app.use('/api/v1/cpu-usage', cpuUsageRoutes);

  return app;
};
```

**Step 5: Commit**

```bash
git add apps/server/src/routes/cpuUsage.ts apps/server/src/services/cpuUsageService.ts apps/server/src/schemas/cpuUsageSchemas.ts apps/server/src/server.ts
git commit -m "feat: add GET /api/v1/cpu-usage endpoint for average CPU utilization"
```

---

## Task 7: Verify Build and End-to-End Flow

**Step 1: Run TypeScript compilation check**

```bash
npx nx run server:build
npx nx run csv-loader:build
```

Expected: Both build successfully with no type errors.

**Step 2: Start DB and run migrations**

```bash
pnpm docker:up
pnpm migrate
```

**Step 3: Load CSV data**

```bash
pnpm csv:load
```

Expected output:
```
Loading resources from .context/attachments/resources.csv...
Parsed 314 resource rows
Loaded 314 resources
Loading metrics from .context/attachments/metrics.csv...
  Loaded 50000 metrics...
  ...
Loaded 622800 total metrics
CSV loading complete.
```

**Step 4: Start server and test endpoint**

```bash
pnpm dev:server
```

Then in another terminal:

```bash
# Test with specific ARN
curl "http://localhost:5000/api/v1/cpu-usage?arn=arn:aws:ec2:us-east-1:727513420129:instance/i-0bf08aba9fb4ec7ac&start=2024-11-07T01:22:00Z&end=2024-11-07T01:22:00Z"

# Test with no ARN (all running instances)
curl "http://localhost:5000/api/v1/cpu-usage"

# Test with time range only
curl "http://localhost:5000/api/v1/cpu-usage?start=2024-11-01T00:00:00Z&end=2024-11-08T00:00:00Z"
```

Expected: JSON response like `{ "average_cpu_utilization": 4.03312 }`

**Step 5: Final commit (if any fixes needed)**

```bash
git add -A
git commit -m "fix: address build/runtime issues from integration testing"
```

---

## Review Checklist (Task 3 prerequisite — review before creating migrations)

Before running migrations, verify:

1. **Resources table covers all CSV columns:**
   - `type_name` -> `typeName` column
   - `resource_id` -> `resourceId` (PK)
   - `region` -> `region`
   - `monthly_cost` -> `monthlyCost`
   - All 16 attribute fields flattened into columns
   - `creation_time` -> `creationTime`

2. **Metrics table covers all CSV columns:**
   - `timestamp` -> `timestamp`
   - `metric_name` -> `metricName`
   - `statistic` -> `statistic`
   - `value` -> `value`
   - `unit` -> `unit`
   - `dimensions.InstanceId` -> `instanceId` (extracted, not raw JSON)

3. **Orphaned metrics are ignored** — 5 metric instance IDs don't exist in resources. During CSV loading, metrics with instanceIds not present in the resources table are skipped.

4. **Index design** — composite index on `(instanceId, metricName, statistic, timestamp)` covers the exact API query pattern.

5. **Only `Average` statistic queried** — the MetricRepository.getAverageCpuUsage filters `statistic = 'Average'` AND `metricName = 'CPUUtilization'`, computing SQL `AVG(value)` across those rows.
