import { ApplicationError } from '@/shared/application';

export class CategoryParentNotFoundError extends ApplicationError {
  readonly code = 'CATEGORY_PARENT_NOT_FOUND';

  constructor(message = 'Parent category not found.') {
    super(message);
  }
}
