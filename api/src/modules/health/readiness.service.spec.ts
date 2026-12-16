import type healthConfig from '@/config/health.config';
import { RedisService } from '@/database/redis/redis.service';
import type { ConfigType } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { READINESS_HEAP_LIMIT_BYTES, READINESS_PROBE_TIMEOUT_MS } from './constants/health.constants';
import { ReadinessService } from './readiness.service';

describe('ReadinessService', () => {
  let query: jest.Mock;
  let ping: jest.Mock;
  let memoryUsageSpy: jest.SpyInstance<NodeJS.MemoryUsage, []>;
  let service: ReadinessService;

  const createService = (cacheTtlMs = 5_000): ReadinessService =>
    new ReadinessService(
      { query } as unknown as DataSource,
      { getClient: () => ({ ping }) } as unknown as RedisService,
      { readiness: { cacheTtlMs } } as ConfigType<typeof healthConfig>,
    );

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-15T12:00:00.000Z'));
    query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    ping = jest.fn().mockResolvedValue('PONG');
    memoryUsageSpy = jest.spyOn(process, 'memoryUsage').mockReturnValue({
      heapUsed: READINESS_HEAP_LIMIT_BYTES - 1,
    } as NodeJS.MemoryUsage);
    service = createService();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reports every check up with the readiness contract when dependencies answer', async () => {
    await expect(service.check()).resolves.toEqual({
      object: 'health.readiness',
      status: 'ok',
      checks: { postgres: 'up', redis: 'up', memory_heap: 'up' },
    });
    expect(query).toHaveBeenCalledWith('SELECT 1');
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('serves the cached result inside the TTL and probes again after it expires', async () => {
    await service.check();
    await service.check();
    jest.advanceTimersByTime(4_999);
    await service.check();

    expect(query).toHaveBeenCalledTimes(1);
    expect(ping).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(2);
    await service.check();

    expect(query).toHaveBeenCalledTimes(2);
    expect(ping).toHaveBeenCalledTimes(2);
  });

  it('does not cache when the TTL is zero', async () => {
    service = createService(0);

    await service.check();
    await service.check();

    expect(query).toHaveBeenCalledTimes(2);
  });

  it('shares one probe among 100 concurrent callers without a valid cache', async () => {
    const results = await Promise.all(Array.from({ length: 100 }, () => service.check()));

    expect(query).toHaveBeenCalledTimes(1);
    expect(ping).toHaveBeenCalledTimes(1);
    expect(new Set(results).size).toBe(1);
  });

  it('caches an unhealthy result too, so a down dependency is not hammered', async () => {
    query.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:5432'));

    const first = await service.check();
    const second = await service.check();

    expect(first.status).toBe('error');
    expect(second).toBe(first);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('reports down without any driver message when PostgreSQL fails', async () => {
    query.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:5432 password=secret'));

    const result = await service.check();

    expect(result).toEqual({
      object: 'health.readiness',
      status: 'error',
      checks: { postgres: 'down', redis: 'up', memory_heap: 'up' },
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('10.0.0.5');
    expect(serialized).not.toContain('secret');
    expect(serialized).not.toContain('ECONNREFUSED');
  });

  it('reports redis down when PING rejects or answers something other than PONG', async () => {
    ping.mockRejectedValueOnce(new Error('Connection is closed.'));
    expect((await service.check()).checks.redis).toBe('down');

    jest.advanceTimersByTime(6_000);
    ping.mockResolvedValueOnce('LOADING');
    expect((await service.check()).checks.redis).toBe('down');
  });

  it('gives up on a hung probe after the probe timeout instead of waiting for the driver', async () => {
    query.mockReturnValue(new Promise(() => undefined));

    const pending = service.check();
    await jest.advanceTimersByTimeAsync(READINESS_PROBE_TIMEOUT_MS);

    await expect(pending).resolves.toEqual(
      expect.objectContaining({ status: 'error', checks: { postgres: 'down', redis: 'up', memory_heap: 'up' } }),
    );
  });

  it('reports memory_heap down above the heap limit', async () => {
    memoryUsageSpy.mockReturnValueOnce({
      heapUsed: READINESS_HEAP_LIMIT_BYTES + 1,
    } as NodeJS.MemoryUsage);

    const result = await service.check();

    expect(result.status).toBe('error');
    expect(result.checks.memory_heap).toBe('down');
  });

  it('recovers on the next probe after the cache expires', async () => {
    query.mockRejectedValueOnce(new Error('down'));
    expect((await service.check()).status).toBe('error');

    jest.advanceTimersByTime(5_001);

    expect((await service.check()).status).toBe('ok');
  });
});
