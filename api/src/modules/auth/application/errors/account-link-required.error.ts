import { ApplicationError } from '@/shared/application';

export class AccountLinkRequiredError extends ApplicationError {
  readonly code = 'ACCOUNT_LINK_REQUIRED';

  constructor() {
    super('An account with this email already exists. Sign in and link the Google provider from the account settings.');
  }
}
