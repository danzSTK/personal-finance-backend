import { CategoryErrorCodes } from '@/modules/categories/application/errors/category-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class CategoryParentTypeMismatchError extends ApplicationError {
  readonly code = CategoryErrorCodes.CATEGORY_PARENT_TYPE_MISMATCH;

  constructor(message = 'Subcategory type must match parent category type.') {
    super(message);
  }
}
