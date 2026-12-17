import { ConfigModule } from '@/config/config.module';
import { PostgresModule } from '@/database/postgres/postgres.module';
import { RedisModule } from '@/database/redis/redis.module';
import { AssetsWorkerModule } from '@/modules/assets/assets-worker.module';
import { NotificationsWorkerModule } from '@/modules/notifications/notifications-worker.module';
import { TransactionsWorkerModule } from '@/modules/transactions/transactions-worker.module';
import { AppEventsModule } from '@/shared/events';
import { JobsModule } from '@/shared/jobs/jobs.module';
import { ObservabilityModule } from '@/shared/observability';
import { OutboxDispatcherModule } from '@/shared/outbox';
import { Module } from '@nestjs/common';
import { OutboxRehydratorsModule } from './composition/outbox-rehydrators.module';
import { WorkerEventConsumersModule } from './composition/worker-event-consumers.module';
import { DependencyMonitorModule } from './operations/dependency-monitor.module';
import { WorkerOperationsModule } from './operations/worker-operations.module';

@Module({
  imports: [
    ConfigModule,
    ObservabilityModule.forWorker(),
    PostgresModule,
    RedisModule,
    JobsModule,
    AppEventsModule,
    OutboxDispatcherModule,
    OutboxRehydratorsModule,
    WorkerEventConsumersModule,
    AssetsWorkerModule,
    NotificationsWorkerModule,
    TransactionsWorkerModule,
    WorkerOperationsModule,
    DependencyMonitorModule,
  ],
})
export class WorkerModule {}
