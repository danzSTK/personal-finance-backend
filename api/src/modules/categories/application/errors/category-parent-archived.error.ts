import { ApplicationError } from '@/shared/application';

export class CategoryParentArchivedError extends ApplicationError {
  readonly code = 'CATEGORY_PARENT_ARCHIVED';

  constructor(message = 'Parent category is archived.') {
    super(message);
  }
}
