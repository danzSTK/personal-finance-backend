import { RedisService } from '@/database/redis/redis.service';
import type { BullmqOperationalRedisService } from '@/shared/jobs/bullmq-operational-redis.service';
import {
  MonitoredDependencies,
  type MonitoredDependency,
} from '@/shared/observability/constants/observability.constants';
import type { DataSource } from 'typeorm';

export const DEPENDENCY_PROBES = Symbol('DEPENDENCY_PROBES');

/** Sonda leve de uma dependência: resolve se estiver saudável e rejeita caso contrário. */
export type DependencyProbe = () => Promise<unknown>;

export type DependencyProbes = Record<MonitoredDependency, DependencyProbe>;

export const createDependencyProbes = (
  dataSource: DataSource,
  cacheRedis: RedisService,
  bullmqRedis: BullmqOperationalRedisService,
): DependencyProbes => ({
  [MonitoredDependencies.POSTGRES]: () => dataSource.query('SELECT 1'),
  [MonitoredDependencies.REDIS_CACHE]: () => cacheRedis.getClient().ping(),
  [MonitoredDependencies.REDIS_BULLMQ]: () => bullmqRedis.ping(),
});
