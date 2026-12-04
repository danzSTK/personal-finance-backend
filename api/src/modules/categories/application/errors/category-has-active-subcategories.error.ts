import { ApplicationError } from '@/shared/application';

export class CategoryHasActiveSubcategoriesError extends ApplicationError {
  readonly code = 'CATEGORY_HAS_ACTIVE_SUBCATEGORIES';

  constructor(message = 'Category has active subcategories and cannot be archived.') {
    super(message);
  }
}
