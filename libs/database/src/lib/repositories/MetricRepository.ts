import { Op } from 'sequelize';
import { sequelize } from '../config/database';
import { MetricModel, MetricCreationAttributes } from '../models/MetricModel';
import { MetricName, MetricStatistic } from '../enums';

export type CpuUsageQuery = {
  instanceIds: string[];
  start?: Date;
  end?: Date;
};

export class MetricRepository {
  async getAverageCpuUsage(query: CpuUsageQuery): Promise<number | null> {
    const where: Record<string, unknown> = {
      metricName: MetricName.CPUUtilization,
      statistic: MetricStatistic.Average,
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
