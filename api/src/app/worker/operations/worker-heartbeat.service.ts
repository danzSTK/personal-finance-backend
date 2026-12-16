import queueConfig from '@/config/queue.config';
import workerConfig from '@/config/worker.config';
import { BullmqOperationalRedisService } from '@/shared/jobs/bullmq-operational-redis.service';
import { PollerBackoff, WorkerPollerNames } from '@/shared/resilience/poller-backoff';
import { reportPollerFailure, reportPollerSuccess } from '@/shared/resilience/poller-backoff-reporter';
import { BeforeApplicationShutdown, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { getWorkerHeartbeatKey } from '@/app/worker/operations/worker-instance';

@Injectable()
export class WorkerHeartbeatService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(WorkerHeartbeatService.name);
  private readonly heartbeatKey: string;
  private interval: NodeJS.Timeout | null = null;
  private isStopped = false;
  // Sem espera adicional: o backoff aqui só controla o log por transição (primeira falha / primeira recuperação).
  private readonly writeState: PollerBackoff;

  constructor(
    private readonly redis: BullmqOperationalRedisService,
    @Inject(queueConfig.KEY) queue: ConfigType<typeof queueConfig>,
    @Inject(workerConfig.KEY)
    private readonly config: ConfigType<typeof workerConfig>,
  ) {
    this.heartbeatKey = getWorkerHeartbeatKey(queue);
    this.writeState = new PollerBackoff(this.config.heartbeat.intervalMs, this.config.heartbeat.intervalMs);
  }

  onModuleInit(): void {
    void this.writeHeartbeat();
    this.interval = setInterval(() => void this.writeHeartbeat(), this.config.heartbeat.intervalMs);
    this.interval.unref();
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.isStopped = true;
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }

    try {
      await this.redis.delete(this.heartbeatKey);
    } catch {
      this.logger.warn(`Failed to remove worker heartbeat. key=${this.heartbeatKey}`);
    }
  }

  private async writeHeartbeat(): Promise<void> {
    if (this.isStopped) {
      return;
    }

    const cycleStartedAt = Date.now();
    try {
      await this.redis.setWithTtl(this.heartbeatKey, new Date().toISOString(), this.config.heartbeat.ttlMs);
      if (this.isStopped) {
        return;
      }
      reportPollerSuccess(this.logger, this.writeState, WorkerPollerNames.WORKER_HEARTBEAT);
    } catch (error) {
      if (this.isStopped) {
        return;
      }
      reportPollerFailure(this.logger, this.writeState, WorkerPollerNames.WORKER_HEARTBEAT, error, cycleStartedAt);
    }
  }
}
