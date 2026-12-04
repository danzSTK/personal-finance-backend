import { CategoryErrorCodes } from '@/modules/categories/application/errors/category-error-codes.constants';
import { ApplicationError } from '@/shared/application';

export class CategoryHasActiveSubcategoriesError extends ApplicationError {
  readonly code = CategoryErrorCodes.CATEGORY_HAS_ACTIVE_SUBCATEGORIES;

  constructor(message = 'Category has active subcategories and cannot be archived.') {
    super(message);
  }
}
