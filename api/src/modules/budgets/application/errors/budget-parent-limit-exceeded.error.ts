import { BudgetErrorCodes } from '@/modules/budgets/application/errors/budget-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export interface BudgetParentLimitExceededDetails {
  parentCategoryId: string;
  parentLimitCents: number;
  currentChildrenSumCents: number;
  requestedLimitCents: number;
  availableForChildrenCents: number;
}

export class BudgetParentLimitExceededError extends ApplicationError {
  readonly code = BudgetErrorCodes.BUDGET_PARENT_LIMIT_EXCEEDED;

  constructor(
    private readonly errorDetails: BudgetParentLimitExceededDetails,
    message = 'Subcategory budgets total exceeds the parent category budget limit.',
  ) {
    super(message);
  }

  get details(): Record<string, unknown> {
    return { ...this.errorDetails };
  }
}
