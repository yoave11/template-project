import Redis from 'ioredis';
import * as dotenv from 'dotenv';
import { RedisOptions } from 'ioredis/built/redis/RedisOptions';

dotenv.config();

const redisConfig = {
  host: process.env['REDIS_HOST'] || 'localhost',
  port: parseInt(process.env['REDIS_PORT'] || '6379'),
  maxRetriesPerRequest: null,
  retryDelayOnFailover: 100,
  lazyConnect: true,
} as RedisOptions;

if (process.env['REDIS_PASSWORD']) {
  redisConfig.password = process.env['REDIS_PASSWORD'];
  redisConfig.username = process.env['REDIS_USERNAME'];
}

const createRedisConnection = (): Redis => {
  if (process.env['REDIS_URL']) {
    return new Redis(process.env['REDIS_URL']);
  }

  return new Redis(redisConfig);
};

export const redis = createRedisConnection();
