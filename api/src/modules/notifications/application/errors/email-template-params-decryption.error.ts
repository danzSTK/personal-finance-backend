import { EmailMessageFailureCode } from '@/modules/notifications/domain/constants/email-message.constants';
import { ApplicationError } from '@/shared/application';

export class EmailTemplateParamsDecryptionError extends ApplicationError {
  readonly code = EmailMessageFailureCode.TEMPLATE_PARAMS_DECRYPTION_FAILED;
  readonly retryable = false;

  constructor() {
    super('Email template params could not be decrypted.');
  }
}
