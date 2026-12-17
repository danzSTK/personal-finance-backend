import type dependencyMonitorConfig from '@/config/dependency-monitor.config';
import type { OperationalAlertService } from '@/shared/observability/alerts/operational-alert.service';
import {
  MonitoredDependencies,
  OperationalAlertSeverities,
} from '@/shared/observability/constants/observability.constants';
import { Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { DependencyHealthMonitor, DependencyStates } from './dependency-health-monitor.service';
import type { DependencyProbes } from './dependency-probes';

describe('DependencyHealthMonitor', () => {
  const config: ConfigType<typeof dependencyMonitorConfig> = {
    intervalMs: 1_000,
    probeTimeoutMs: 200,
    failureThreshold: 3,
    recoveryThreshold: 2,
  };

  let postgres: jest.Mock;
  let redisCache: jest.Mock;
  let redisBullmq: jest.Mock;
  let notify: jest.Mock;
  let logError: jest.SpyInstance;
  let logInfo: jest.SpyInstance;
  let logWarn: jest.SpyInstance;
  let monitor: DependencyHealthMonitor;

  const createMonitor = (overrides: Partial<typeof config> = {}): DependencyHealthMonitor =>
    new DependencyHealthMonitor(
      {
        [MonitoredDependencies.POSTGRES]: postgres,
        [MonitoredDependencies.REDIS_CACHE]: redisCache,
        [MonitoredDependencies.REDIS_BULLMQ]: redisBullmq,
      } satisfies DependencyProbes,
      { ...config, ...overrides },
      { notify } as unknown as OperationalAlertService,
    );

  const cycles = async (count: number): Promise<void> => {
    for (let index = 0; index < count; index += 1) {
      await monitor.runCycle();
    }
  };

  beforeEach(() => {
    jest.useFakeTimers();
    postgres = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    redisCache = jest.fn().mockResolvedValue('PONG');
    redisBullmq = jest.fn().mockResolvedValue('PONG');
    notify = jest.fn();
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    logInfo = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    logWarn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    monitor = createMonitor();
  });

  afterEach(() => {
    monitor.onModuleDestroy();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('starts UP and stays silent while every probe succeeds', async () => {
    await cycles(5);

    expect(monitor.isAvailable(MonitoredDependencies.POSTGRES)).toBe(true);
    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.UP);
    expect(notify).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
    expect(logInfo).not.toHaveBeenCalled();
    expect(logWarn).not.toHaveBeenCalled();
  });

  it('does not alert or change availability for flapping below the failure threshold', async () => {
    postgres.mockRejectedValueOnce(new Error('down')).mockRejectedValueOnce(new Error('down'));

    await cycles(2);
    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.SUSPECT);
    expect(monitor.isAvailable(MonitoredDependencies.POSTGRES)).toBe(true);

    await cycles(1);
    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.UP);

    // Uma nova falha começa a contagem do zero: 2 falhas + 1 sucesso + 2 falhas continua abaixo do limite.
    postgres.mockRejectedValueOnce(new Error('down')).mockRejectedValueOnce(new Error('down'));
    await cycles(2);

    expect(monitor.isAvailable(MonitoredDependencies.POSTGRES)).toBe(true);
    expect(notify).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  });

  it('declares DOWN after the failure threshold with exactly one log and one CRITICAL alert', async () => {
    postgres.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:5432 password=secret'));

    await cycles(3);

    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.DOWN);
    expect(monitor.isAvailable(MonitoredDependencies.POSTGRES)).toBe(false);
    expect(monitor.isAvailable(MonitoredDependencies.REDIS_CACHE)).toBe(true);
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith({
      event: 'DEPENDENCY_UNAVAILABLE',
      dependency: 'postgres',
      consecutiveFailures: 3,
    });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        alertKey: 'worker:dependency:postgres',
        event: 'DEPENDENCY_UNAVAILABLE',
        severity: OperationalAlertSeverities.CRITICAL,
        metadata: { dependency: 'postgres', consecutiveFailures: 3 },
      }),
    );
    expect(JSON.stringify([notify.mock.calls, logError.mock.calls])).not.toMatch(/ECONNREFUSED|secret|10\.0\.0\.5/);
  });

  it('stays silent on cycles after DOWN without a transition', async () => {
    postgres.mockRejectedValue(new Error('down'));

    await cycles(20);

    expect(notify).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('recovers after the recovery threshold with one log and one RESOLVED alert sharing the alert key', async () => {
    postgres.mockRejectedValueOnce(new Error('down')).mockRejectedValueOnce(new Error('down'));
    postgres.mockRejectedValueOnce(new Error('down'));
    await cycles(3);
    notify.mockClear();

    await cycles(1);
    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.RECOVERING);
    expect(monitor.isAvailable(MonitoredDependencies.POSTGRES)).toBe(false);
    expect(notify).not.toHaveBeenCalled();

    await cycles(1);
    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.UP);
    expect(monitor.isAvailable(MonitoredDependencies.POSTGRES)).toBe(true);
    expect(logInfo).toHaveBeenCalledTimes(1);
    expect(logInfo).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'DEPENDENCY_RECOVERED', dependency: 'postgres' }),
    );
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        alertKey: 'worker:dependency:postgres',
        severity: OperationalAlertSeverities.RESOLVED,
      }),
    );

    await cycles(5);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('returns to DOWN without new alerts when a probe fails while recovering', async () => {
    postgres
      .mockRejectedValueOnce(new Error('down'))
      .mockRejectedValueOnce(new Error('down'))
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(1)
      .mockRejectedValueOnce(new Error('down'));
    await cycles(5);

    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.DOWN);
    expect(notify).toHaveBeenCalledTimes(1);

    await cycles(2);
    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.UP);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('counts a probe that exceeds the timeout as a failure', async () => {
    postgres.mockImplementation(() => new Promise(() => undefined));

    const first = monitor.runCycle();
    await jest.advanceTimersByTimeAsync(config.probeTimeoutMs);
    await first;
    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.SUSPECT);

    for (let index = 0; index < 2; index += 1) {
      const cycle = monitor.runCycle();
      await jest.advanceTimersByTimeAsync(config.probeTimeoutMs);
      await cycle;
    }

    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.DOWN);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('tracks each dependency independently with its own alert key', async () => {
    redisCache.mockRejectedValue(new Error('down'));
    redisBullmq.mockRejectedValue(new Error('down'));

    await cycles(3);

    expect(monitor.isAvailable(MonitoredDependencies.POSTGRES)).toBe(true);
    expect(monitor.isAvailable(MonitoredDependencies.REDIS_CACHE)).toBe(false);
    expect(monitor.isAvailable(MonitoredDependencies.REDIS_BULLMQ)).toBe(false);
    expect(notify.mock.calls.map(([alert]: [{ alertKey: string }]) => alert.alertKey).sort()).toEqual([
      'worker:dependency:redis-bullmq',
      'worker:dependency:redis-cache',
    ]);
  });

  it('treats a probe that throws synchronously as a failure', async () => {
    postgres.mockImplementation(() => {
      throw new Error('boom');
    });

    await cycles(3);

    expect(monitor.getState(MonitoredDependencies.POSTGRES)).toBe(DependencyStates.DOWN);
  });

  describe('scheduling', () => {
    it('runs a cycle per interval and never starts a cycle before the previous one finishes', async () => {
      let release: (() => void) | undefined;
      postgres.mockImplementationOnce(
        () =>
          new Promise<void>(resolve => {
            release = resolve;
          }),
      );
      monitor = createMonitor({ probeTimeoutMs: 10_000 });
      monitor.onModuleInit();

      await jest.advanceTimersByTimeAsync(1_000);
      expect(postgres).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(5_000);
      expect(postgres).toHaveBeenCalledTimes(1);

      release?.();
      await jest.advanceTimersByTimeAsync(1_000);
      expect(postgres).toHaveBeenCalledTimes(2);
    });

    it('stops scheduling and ignores in-flight results after destroy', async () => {
      postgres.mockRejectedValue(new Error('down'));
      monitor.onModuleInit();

      await jest.advanceTimersByTimeAsync(1_000);
      monitor.onModuleDestroy();
      await jest.advanceTimersByTimeAsync(10_000);

      expect(postgres).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    });
  });
});
