import { BudgetErrorCodes } from '@/modules/budgets/application/errors/budget-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class BudgetCategoryIneligibleError extends ApplicationError {
  readonly code = BudgetErrorCodes.BUDGET_CATEGORY_INELIGIBLE;

  constructor(message = 'Only user-managed EXPENSE categories can have budgets.') {
    super(message);
  }
}
