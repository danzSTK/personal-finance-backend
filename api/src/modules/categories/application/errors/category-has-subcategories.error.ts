import { ApplicationError } from '@/shared/application';

export class CategoryHasSubcategoriesError extends ApplicationError {
  readonly code = 'CATEGORY_HAS_SUBCATEGORIES';

  constructor(message = 'Category has subcategories and cannot be deleted.') {
    super(message);
  }
}
