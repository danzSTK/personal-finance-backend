import workerConfig from '@/config/worker.config';
import { EmailJobQueueProducer } from '@/modules/notifications/application/queues/email-job-queue-producer.port';
import { IEmailMessageRepository } from '@/modules/notifications/domain/repositories/email-message.repository.interface';
import { MonitoredDependencies } from '@/shared/observability/constants/observability.constants';
import {
  DEPENDENCY_AVAILABILITY,
  type IDependencyAvailability,
} from '@/shared/resilience/dependency-availability.port';
import { PollerBackoff, WorkerPollerNames } from '@/shared/resilience/poller-backoff';
import { reportPollerFailure, reportPollerSuccess } from '@/shared/resilience/poller-backoff-reporter';
import { BeforeApplicationShutdown, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

@Injectable()
export class EmailMessageEnqueueReconciler implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(EmailMessageEnqueueReconciler.name);
  private interval: NodeJS.Timeout | null = null;
  private isRunning = false;
  private isDraining = false;
  private readonly backoff: PollerBackoff;

  constructor(
    private readonly repository: IEmailMessageRepository,
    private readonly producer: EmailJobQueueProducer,
    @Inject(workerConfig.KEY)
    private readonly config: ConfigType<typeof workerConfig>,
    @Inject(DEPENDENCY_AVAILABILITY)
    private readonly dependencies: IDependencyAvailability,
  ) {
    this.backoff = new PollerBackoff(this.config.emailReconciliation.intervalMs, this.config.pollerBackoffMaxMs);
  }

  onModuleInit(): void {
    this.interval = setInterval(() => void this.reconcile(), this.config.emailReconciliation.intervalMs);
    this.interval.unref();
  }

  beforeApplicationShutdown(): void {
    this.isDraining = true;
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  async reconcile(): Promise<void> {
    if (this.isRunning || this.isDraining) {
      return;
    }

    if (!this.dependencies.isAvailable(MonitoredDependencies.POSTGRES) || !this.backoff.canAttempt()) {
      return;
    }

    this.isRunning = true;
    const cycleStartedAt = Date.now();
    try {
      const cutoff = new Date(Date.now() - this.config.emailReconciliation.staleAfterMs);
      const messages = await this.repository.findReenqueuableBefore(cutoff, this.config.emailReconciliation.batchSize);

      for (const message of messages) {
        if (this.isDraining) {
          break;
        }
        try {
          await this.producer.enqueueEmailMessage(message.id);
        } catch (error) {
          this.logger.error(
            `Failed to reconcile email message enqueue. emailMessageId=${message.id}`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }

      reportPollerSuccess(this.logger, this.backoff, WorkerPollerNames.EMAIL_RECONCILER);
    } catch (error) {
      reportPollerFailure(this.logger, this.backoff, WorkerPollerNames.EMAIL_RECONCILER, error, cycleStartedAt);
    } finally {
      this.isRunning = false;
    }
  }
}
