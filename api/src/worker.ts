import { ProcessRoles } from '@/common/models/constants/process-role.constants';
import { assertProcessRole } from '@/app/shared/assert-process-role';
import { failBootstrap } from '@/app/shared/bootstrap-failure';
import { getWorkerInstanceId } from '@/app/worker/operations/worker-instance';
import { WorkerModule } from '@/app/worker/worker.module';
import { OutboxProcessorService } from '@/shared/outbox/services/outbox-processor.service';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger as PinoNestLogger } from 'nestjs-pino';

async function bootstrap(): Promise<void> {
  assertProcessRole(ProcessRoles.WORKER);

  const app = await NestFactory.createApplicationContext(WorkerModule, {
    bufferLogs: true,
    // Sem isso o Nest encerra o processo por conta própria e o BOOTSTRAP_FAILED nunca é registrado.
    abortOnError: false,
  });
  app.useLogger(app.get(PinoNestLogger));
  app.enableShutdownHooks();
  await app.get(OutboxProcessorService).start();

  Logger.log(
    `Worker started. processRole=${ProcessRoles.WORKER} instanceId=${getWorkerInstanceId()} pid=${process.pid} capabilities=outbox,email,events`,
    'WorkerBootstrap',
  );
}

bootstrap().catch((error: unknown) => failBootstrap(error, ProcessRoles.WORKER));
