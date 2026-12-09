import { DomainError } from '@/shared/domain';

export class InvalidBudgetError extends DomainError {
  readonly code = 'INVALID_BUDGET';

  constructor(message = 'Invalid budget.') {
    super(message);
  }
}
