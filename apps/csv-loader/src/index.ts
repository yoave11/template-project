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
