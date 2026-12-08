import { BudgetErrorCodes } from '@/modules/budgets/application/errors/budget-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export interface BudgetLimitBelowSubcategoriesSumDetails {
  childrenSumCents: number;
  requestedLimitCents: number;
  deficitCents: number;
}

export class BudgetLimitBelowSubcategoriesSumError extends ApplicationError {
  readonly code = BudgetErrorCodes.BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM;

  constructor(
    private readonly errorDetails: BudgetLimitBelowSubcategoriesSumDetails,
    message = 'Parent budget limit cannot be lower than the sum of subcategory budgets.',
  ) {
    super(message);
  }

  get details(): Record<string, unknown> {
    return { ...this.errorDetails };
  }
}
