import { ApplicationError } from '@/shared/application';

export class GoogleEmailNotVerifiedError extends ApplicationError {
  readonly code = 'GOOGLE_EMAIL_NOT_VERIFIED';

  constructor() {
    super('The Google account does not have a verified email address.');
  }
}
