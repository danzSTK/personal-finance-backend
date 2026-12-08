import { BudgetErrorCodes } from '@/modules/budgets/application/errors/budget-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class BudgetCategoryArchivedError extends ApplicationError {
  readonly code = BudgetErrorCodes.BUDGET_CATEGORY_ARCHIVED;

  constructor(message = 'Cannot create or update a budget for an archived category.') {
    super(message);
  }
}
