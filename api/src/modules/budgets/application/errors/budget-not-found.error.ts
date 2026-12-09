import { BudgetErrorCodes } from '@/modules/budgets/application/errors/budget-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class BudgetNotFoundError extends ApplicationError {
  readonly code = BudgetErrorCodes.BUDGET_NOT_FOUND;

  constructor(message = 'Budget not found.') {
    super(message);
  }
}
