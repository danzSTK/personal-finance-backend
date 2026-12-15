import Joi from 'joi';
import dependencyMonitorConfig from './dependency-monitor.config';
import { workerResilienceEnvSchema } from './worker-resilience-env.schema';

describe('workerResilienceEnvSchema', () => {
  const schema = Joi.object(workerResilienceEnvSchema);

  it('applies the documented defaults when no variable is set', () => {
    const { error, value } = schema.validate({}) as { error?: Joi.ValidationError; value: Record<string, number> };

    expect(error).toBeUndefined();
    expect(value).toEqual({
      DEPENDENCY_MONITOR_INTERVAL_MS: 15000,
      DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS: 2000,
      DEPENDENCY_MONITOR_FAILURE_THRESHOLD: 3,
      DEPENDENCY_MONITOR_RECOVERY_THRESHOLD: 2,
      WORKER_POLLER_BACKOFF_MAX_MS: 60000,
    });
  });

  it.each([
    ['DEPENDENCY_MONITOR_FAILURE_THRESHOLD', '0'],
    ['DEPENDENCY_MONITOR_RECOVERY_THRESHOLD', '0'],
    ['DEPENDENCY_MONITOR_INTERVAL_MS', 'abc'],
    ['DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS', '-1'],
    ['WORKER_POLLER_BACKOFF_MAX_MS', '10'],
  ])('rejects invalid %s=%s', (key, rawValue) => {
    expect(schema.validate({ [key]: rawValue }).error).toBeDefined();
  });
});

describe('dependencyMonitorConfig', () => {
  const keys = [
    'DEPENDENCY_MONITOR_INTERVAL_MS',
    'DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS',
    'DEPENDENCY_MONITOR_FAILURE_THRESHOLD',
    'DEPENDENCY_MONITOR_RECOVERY_THRESHOLD',
  ];
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));

  afterEach(() => {
    for (const key of keys) {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    }
  });

  it('uses the documented defaults and honors the environment', () => {
    for (const key of keys) {
      delete process.env[key];
    }
    expect(dependencyMonitorConfig()).toEqual({
      intervalMs: 15_000,
      probeTimeoutMs: 2_000,
      failureThreshold: 3,
      recoveryThreshold: 2,
    });

    process.env.DEPENDENCY_MONITOR_INTERVAL_MS = '250';
    process.env.DEPENDENCY_MONITOR_FAILURE_THRESHOLD = '5';
    expect(dependencyMonitorConfig()).toMatchObject({ intervalMs: 250, failureThreshold: 5 });
  });
});
