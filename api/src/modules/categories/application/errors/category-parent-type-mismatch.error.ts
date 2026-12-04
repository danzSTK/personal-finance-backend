import { ApplicationError } from '@/shared/application';

export class CategoryParentTypeMismatchError extends ApplicationError {
  readonly code = 'CATEGORY_PARENT_TYPE_MISMATCH';

  constructor(message = 'Subcategory type must match parent category type.') {
    super(message);
  }
}
