import { ConfigModule } from '@/config/config.module';
import { CreatePasswordChangeBlockedEmailMessageUseCase } from '@/modules/notifications/application/use-cases/create-password-change-blocked-email-message/create-password-change-blocked-email-message.use-case';
import { CreatePasswordChangedEmailMessageUseCase } from '@/modules/notifications/application/use-cases/create-password-changed-email-message/create-password-changed-email-message.use-case';
import { UsersPersistenceModule } from '@/modules/users/users-persistence.module';
import { JobsModule } from '@/shared/jobs/jobs.module';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { EmailJobQueueProducer } from './application/queues/email-job-queue-producer.port';
import { CreateEmailVerificationMessageUseCase } from './application/use-cases/create-email-verification-message/create-email-verification-message.use-case';
import { CreateWelcomeEmailMessageUseCase } from './application/use-cases/create-welcome-email-message/create-welcome-email-message.use-case';
import { EmailTemplateParamsCipher } from './application/ports/email-template-params-cipher.port';
import { BullmqEmailJobQueueProducer } from './infrastructure/queues/bullmq-email-job-queue-producer';
import { AesGcmEmailTemplateParamsCipher } from './infrastructure/security/aes-gcm-email-template-params.cipher';
import { NotificationsQueues } from './infrastructure/queues/email-job.constants';
import { NotificationsPersistenceModule } from './notifications-persistence.module';

@Module({
  imports: [
    ConfigModule,
    JobsModule,
    UsersPersistenceModule,
    NotificationsPersistenceModule,
    BullModule.registerQueue({ name: NotificationsQueues.EMAIL }),
  ],
  providers: [
    { provide: EmailJobQueueProducer, useClass: BullmqEmailJobQueueProducer },
    { provide: EmailTemplateParamsCipher, useClass: AesGcmEmailTemplateParamsCipher },
    CreateEmailVerificationMessageUseCase,
    CreateWelcomeEmailMessageUseCase,
    CreatePasswordChangeBlockedEmailMessageUseCase,
    CreatePasswordChangedEmailMessageUseCase,
  ],
  exports: [
    NotificationsPersistenceModule,
    EmailJobQueueProducer,
    EmailTemplateParamsCipher,
    CreateEmailVerificationMessageUseCase,
    CreateWelcomeEmailMessageUseCase,
    CreatePasswordChangeBlockedEmailMessageUseCase,
    CreatePasswordChangedEmailMessageUseCase,
    BullModule,
  ],
})
export class NotificationsProducerModule {}
