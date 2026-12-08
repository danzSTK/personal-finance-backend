import type { BudgetHierarchyConflictDetail } from '@/modules/budgets/application/ports';
import { CategoryErrorCodes } from '@/modules/categories/application/errors/category-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class CategoryMergeBudgetLimitExceededError extends ApplicationError {
  readonly code = CategoryErrorCodes.CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED;

  constructor(
    readonly conflicts: BudgetHierarchyConflictDetail[],
    message = 'Merging budgets would exceed the parent category budget limit.',
  ) {
    super(message);
  }

  get details(): Record<string, unknown> {
    return {
      conflicts: this.conflicts,
    };
  }
}
