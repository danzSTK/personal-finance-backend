import { registerAs } from '@nestjs/config';

const readNumber = (key: string, defaultValue: number): number => {
  const rawValue = process.env[key];
  return rawValue === undefined ? defaultValue : Number(rawValue);
};

export interface DependencyMonitorConfig {
  intervalMs: number;
  probeTimeoutMs: number;
  failureThreshold: number;
  recoveryThreshold: number;
}

export default registerAs(
  'dependencyMonitor',
  (): DependencyMonitorConfig => ({
    intervalMs: readNumber('DEPENDENCY_MONITOR_INTERVAL_MS', 15_000),
    probeTimeoutMs: readNumber('DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS', 2_000),
    failureThreshold: readNumber('DEPENDENCY_MONITOR_FAILURE_THRESHOLD', 3),
    recoveryThreshold: readNumber('DEPENDENCY_MONITOR_RECOVERY_THRESHOLD', 2),
  }),
);
