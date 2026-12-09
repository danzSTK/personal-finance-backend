import { CategoryErrorCodes } from '@/modules/categories/application/errors/category-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class CategoryMergeBudgetConflictError extends ApplicationError {
  readonly code = CategoryErrorCodes.CATEGORY_MERGE_BUDGET_CONFLICT;

  constructor(
    readonly conflictingYearMonths: string[],
    message = 'Source and target categories already have budgets in the same month.',
  ) {
    super(message);
  }

  get details(): Record<string, unknown> {
    return {
      conflictingYearMonths: this.conflictingYearMonths,
    };
  }
}
