import { CategoryErrorCodes } from '@/modules/categories/application/errors/category-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class CategoryParentNotFoundError extends ApplicationError {
  readonly code = CategoryErrorCodes.CATEGORY_PARENT_NOT_FOUND;

  constructor(message = 'Parent category not found.') {
    super(message);
  }
}
