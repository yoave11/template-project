import { Router, Request, Response } from 'express';
import { cpuUsageQuerySchema } from '../schemas/cpuUsageSchemas';
import { getAverageCpuUsage } from '../services/cpuUsageService';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const parsed = cpuUsageQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: 'Invalid query parameters', details: parsed.error.errors });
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
