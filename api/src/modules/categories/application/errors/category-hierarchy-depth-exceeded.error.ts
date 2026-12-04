import { CategoryErrorCodes } from '@/modules/categories/application/errors/category-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class CategoryHierarchyDepthExceededError extends ApplicationError {
  readonly code = CategoryErrorCodes.CATEGORY_HIERARCHY_DEPTH_EXCEEDED;

  constructor(message = 'Category hierarchy supports at most 2 levels.') {
    super(message);
  }
}
