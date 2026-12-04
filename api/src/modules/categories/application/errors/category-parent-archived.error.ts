import { CategoryErrorCodes } from '@/modules/categories/application/errors/category-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class CategoryParentArchivedError extends ApplicationError {
  readonly code = CategoryErrorCodes.CATEGORY_PARENT_ARCHIVED;

  constructor(message = 'Parent category is archived.') {
    super(message);
  }
}
