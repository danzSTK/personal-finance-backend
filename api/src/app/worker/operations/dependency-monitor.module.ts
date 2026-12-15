import { RedisService } from '@/database/redis/redis.service';
import { BullmqOperationalRedisService } from '@/shared/jobs/bullmq-operational-redis.service';
import { DEPENDENCY_AVAILABILITY } from '@/shared/resilience/dependency-availability.port';
import { Global, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DependencyHealthMonitor } from './dependency-health-monitor.service';
import { createDependencyProbes, DEPENDENCY_PROBES } from './dependency-probes';
import { WorkerOperationsModule } from './worker-operations.module';

/**
 * Monitor de dependências exclusivo do processo worker. Global para que os pollers (outbox,
 * reconciliadores) consumam apenas a porta `DEPENDENCY_AVAILABILITY`, sem importar o monitor.
 */
@Global()
@Module({
  imports: [WorkerOperationsModule],
  providers: [
    {
      provide: DEPENDENCY_PROBES,
      inject: [DataSource, RedisService, BullmqOperationalRedisService],
      useFactory: createDependencyProbes,
    },
    DependencyHealthMonitor,
    { provide: DEPENDENCY_AVAILABILITY, useExisting: DependencyHealthMonitor },
  ],
  exports: [DEPENDENCY_AVAILABILITY],
})
export class DependencyMonitorModule {}
