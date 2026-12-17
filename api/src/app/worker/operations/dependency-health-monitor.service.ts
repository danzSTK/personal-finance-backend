import dependencyMonitorConfig from '@/config/dependency-monitor.config';
import { OperationalAlertService } from '@/shared/observability/alerts/operational-alert.service';
import {
  MonitoredDependencies,
  ObservabilityLogEvents,
  OperationalAlertKeys,
  OperationalAlertSeverities,
  type MonitoredDependency,
} from '@/shared/observability/constants/observability.constants';
import type { IDependencyAvailability } from '@/shared/resilience/dependency-availability.port';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { DEPENDENCY_PROBES, type DependencyProbe, type DependencyProbes } from './dependency-probes';

export const DependencyStates = {
  UP: 'UP',
  SUSPECT: 'SUSPECT',
  DOWN: 'DOWN',
  RECOVERING: 'RECOVERING',
} as const;

export type DependencyState = (typeof DependencyStates)[keyof typeof DependencyStates];

interface DependencyTracker {
  state: DependencyState;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
}

const DEPENDENCY_LABELS: Record<MonitoredDependency, string> = {
  [MonitoredDependencies.POSTGRES]: 'PostgreSQL',
  [MonitoredDependencies.REDIS_CACHE]: 'Redis de cache',
  [MonitoredDependencies.REDIS_BULLMQ]: 'Redis do BullMQ',
};

const MONITORED_DEPENDENCIES = Object.values(MonitoredDependencies);

/**
 * Sonda periodicamente PostgreSQL e os dois Redis e mantém uma máquina de estados com
 * histerese por dependência: UP -> SUSPECT -> DOWN (N falhas seguidas) -> RECOVERING -> UP
 * (M sucessos seguidos). Cada transição para DOWN/UP gera exatamente um log e um alerta
 * operacional; ciclos sem transição são silenciosos. Fonte única do alerta de dependência.
 *
 * `isAvailable` considera indisponível todo estado diferente de UP/SUSPECT: durante
 * RECOVERING a dependência ainda não foi declarada recuperada.
 */
@Injectable()
export class DependencyHealthMonitor implements IDependencyAvailability, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DependencyHealthMonitor.name);
  private readonly trackers = new Map<MonitoredDependency, DependencyTracker>();
  private timer: NodeJS.Timeout | null = null;
  private isStopped = false;

  constructor(
    @Inject(DEPENDENCY_PROBES) private readonly probes: DependencyProbes,
    @Inject(dependencyMonitorConfig.KEY)
    private readonly config: ConfigType<typeof dependencyMonitorConfig>,
    private readonly alerts: OperationalAlertService,
  ) {
    for (const dependency of MONITORED_DEPENDENCIES) {
      this.trackers.set(dependency, { state: DependencyStates.UP, consecutiveFailures: 0, consecutiveSuccesses: 0 });
    }
  }

  onModuleInit(): void {
    this.isStopped = false;
    this.scheduleNextCycle();
  }

  onModuleDestroy(): void {
    this.isStopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  isAvailable(dependency: MonitoredDependency): boolean {
    const { state } = this.tracker(dependency);
    return state === DependencyStates.UP || state === DependencyStates.SUSPECT;
  }

  getState(dependency: MonitoredDependency): DependencyState {
    return this.tracker(dependency).state;
  }

  /** Executa um ciclo de sondas. Público para testes; nunca rejeita. */
  async runCycle(): Promise<void> {
    const results = await Promise.all(
      MONITORED_DEPENDENCIES.map(async dependency => ({
        dependency,
        healthy: await this.probe(this.probes[dependency]),
      })),
    );

    if (this.isStopped) {
      return;
    }

    for (const { dependency, healthy } of results) {
      if (healthy) {
        this.recordSuccess(dependency);
      } else {
        this.recordFailure(dependency);
      }
    }
  }

  private scheduleNextCycle(): void {
    if (this.isStopped) {
      return;
    }

    // setTimeout encadeado (e não setInterval) garante que um ciclo nunca comece antes do anterior terminar.
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.runCycle().finally(() => this.scheduleNextCycle());
    }, this.config.intervalMs);
    this.timer.unref();
  }

  private async probe(probe: DependencyProbe): Promise<boolean> {
    let timeout: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error('probe timeout')), this.config.probeTimeoutMs);
      timeout.unref();
    });

    try {
      await Promise.race([Promise.resolve().then(probe), timeoutPromise]);
      return true;
    } catch {
      return false;
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  }

  private recordFailure(dependency: MonitoredDependency): void {
    const tracker = this.tracker(dependency);
    tracker.consecutiveFailures += 1;
    tracker.consecutiveSuccesses = 0;

    switch (tracker.state) {
      case DependencyStates.UP:
      case DependencyStates.SUSPECT:
        tracker.state = DependencyStates.SUSPECT;
        if (tracker.consecutiveFailures >= this.config.failureThreshold) {
          tracker.state = DependencyStates.DOWN;
          this.reportUnavailable(dependency, tracker.consecutiveFailures);
        }
        break;
      case DependencyStates.RECOVERING:
        // Falha durante a recuperação: segue DOWN, sem novo alerta (o DOWN já foi anunciado).
        tracker.state = DependencyStates.DOWN;
        break;
      case DependencyStates.DOWN:
        break;
    }
  }

  private recordSuccess(dependency: MonitoredDependency): void {
    const tracker = this.tracker(dependency);
    tracker.consecutiveSuccesses += 1;
    tracker.consecutiveFailures = 0;

    switch (tracker.state) {
      case DependencyStates.SUSPECT:
        tracker.state = DependencyStates.UP;
        tracker.consecutiveSuccesses = 0;
        break;
      case DependencyStates.DOWN:
      case DependencyStates.RECOVERING:
        tracker.state = DependencyStates.RECOVERING;
        if (tracker.consecutiveSuccesses >= this.config.recoveryThreshold) {
          tracker.state = DependencyStates.UP;
          tracker.consecutiveSuccesses = 0;
          this.reportRecovered(dependency);
        }
        break;
      case DependencyStates.UP:
        tracker.consecutiveSuccesses = 0;
        break;
    }
  }

  private reportUnavailable(dependency: MonitoredDependency, consecutiveFailures: number): void {
    this.logger.error({
      event: ObservabilityLogEvents.DEPENDENCY_UNAVAILABLE,
      dependency,
      consecutiveFailures,
    });
    this.alerts.notify({
      alertKey: OperationalAlertKeys.dependency(dependency),
      event: ObservabilityLogEvents.DEPENDENCY_UNAVAILABLE,
      severity: OperationalAlertSeverities.CRITICAL,
      title: `${DEPENDENCY_LABELS[dependency]} indisponível`,
      summary: `${DEPENDENCY_LABELS[dependency]} falhou em ${consecutiveFailures} sondas seguidas pelo worker.`,
      metadata: { dependency, consecutiveFailures },
    });
  }

  private reportRecovered(dependency: MonitoredDependency): void {
    this.logger.log({
      event: ObservabilityLogEvents.DEPENDENCY_RECOVERED,
      dependency,
      consecutiveSuccesses: this.config.recoveryThreshold,
    });
    this.alerts.notify({
      alertKey: OperationalAlertKeys.dependency(dependency),
      event: ObservabilityLogEvents.DEPENDENCY_RECOVERED,
      severity: OperationalAlertSeverities.RESOLVED,
      title: `${DEPENDENCY_LABELS[dependency]} recuperado`,
      summary: `${DEPENDENCY_LABELS[dependency]} voltou a responder às sondas do worker.`,
      metadata: { dependency },
    });
  }

  private tracker(dependency: MonitoredDependency): DependencyTracker {
    const tracker = this.trackers.get(dependency);
    if (!tracker) {
      throw new Error(`Unknown monitored dependency: ${dependency}`);
    }

    return tracker;
  }
}
