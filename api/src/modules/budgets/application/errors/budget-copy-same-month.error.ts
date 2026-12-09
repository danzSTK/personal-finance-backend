import { BudgetErrorCodes } from '@/modules/budgets/application/errors/budget-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class BudgetCopySameMonthError extends ApplicationError {
  readonly code = BudgetErrorCodes.BUDGET_COPY_SAME_MONTH;

  constructor(message = 'Source and target yearMonth must be different.') {
    super(message);
  }
}
