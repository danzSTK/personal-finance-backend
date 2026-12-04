import { CategoryErrorCodes } from '@/modules/categories/application/errors/category-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class CategoryHasSubcategoriesError extends ApplicationError {
  readonly code = CategoryErrorCodes.CATEGORY_HAS_SUBCATEGORIES;

  constructor(message = 'Category has subcategories and cannot be deleted.') {
    super(message);
  }
}
