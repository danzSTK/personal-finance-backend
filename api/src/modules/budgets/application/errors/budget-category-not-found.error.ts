import { BudgetErrorCodes } from '@/modules/budgets/application/errors/budget-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class BudgetCategoryNotFoundError extends ApplicationError {
  readonly code = BudgetErrorCodes.BUDGET_CATEGORY_NOT_FOUND;

  constructor(message = 'Budget category not found.') {
    super(message);
  }
}
