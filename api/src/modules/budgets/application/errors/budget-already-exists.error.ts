import { BudgetErrorCodes } from '@/modules/budgets/application/errors/budget-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class BudgetAlreadyExistsError extends ApplicationError {
  readonly code = BudgetErrorCodes.BUDGET_ALREADY_EXISTS;

  constructor(message = 'A budget already exists for this category and month.') {
    super(message);
  }
}
