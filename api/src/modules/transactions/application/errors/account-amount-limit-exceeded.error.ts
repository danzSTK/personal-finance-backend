import { ApplicationError } from '@/shared/application';

export const ACCOUNT_AMOUNT_LIMIT_EXCEEDED_CODE = 'ACCOUNT_AMOUNT_LIMIT_EXCEEDED';

/** O volume da conta (`saldo inicial + soma dos lançamentos`) ultrapassaria o maior inteiro seguro. */
export class AccountAmountLimitExceededError extends ApplicationError {
  readonly code = ACCOUNT_AMOUNT_LIMIT_EXCEEDED_CODE;

  constructor(message = 'Account total transaction volume would exceed the supported limit.') {
    super(message);
  }
}
