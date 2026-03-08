import { resourceRepository, metricRepository } from '@bismarck/database';

export type CpuUsageParams = {
  arn?: string;
  start?: string;
  end?: string;
};

export const getAverageCpuUsage = async (
  params: CpuUsageParams
): Promise<number | null> => {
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
