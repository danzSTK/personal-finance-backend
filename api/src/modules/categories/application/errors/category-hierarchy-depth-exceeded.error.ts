import { ApplicationError } from '@/shared/application';

export class CategoryHierarchyDepthExceededError extends ApplicationError {
  readonly code = 'CATEGORY_HIERARCHY_DEPTH_EXCEEDED';

  constructor(message = 'Category hierarchy supports at most 2 levels.') {
    super(message);
  }
}
