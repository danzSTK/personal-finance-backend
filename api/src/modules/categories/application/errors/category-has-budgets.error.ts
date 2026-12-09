import { CategoryErrorCodes } from '@/modules/categories/application/errors/category-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class CategoryHasBudgetsError extends ApplicationError {
  readonly code = CategoryErrorCodes.CATEGORY_HAS_BUDGETS;

  constructor(
    private readonly budgetsCount?: number,
    message = 'Category has budgets and cannot be deleted.',
  ) {
    super(message);
  }

  get details(): Record<string, unknown> | null {
    if (this.budgetsCount === undefined) {
      return null;
    }

    return {
      budgetsCount: this.budgetsCount,
    };
  }
}
