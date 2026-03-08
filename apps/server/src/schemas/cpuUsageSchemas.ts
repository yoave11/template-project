import { z } from 'zod';

export const cpuUsageQuerySchema = z.object({
  arn: z.string().optional(),
  start: z.string().datetime({ offset: true }).optional(),
  end: z.string().datetime({ offset: true }).optional(),
});

export type CpuUsageQueryInput = z.infer<typeof cpuUsageQuerySchema>;
