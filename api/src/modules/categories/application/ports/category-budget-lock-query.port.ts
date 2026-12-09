import { CategoryType } from '@/common/models/enums';
import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';

export interface CategoryBudgetEligibilitySnapshot {
  readonly id: string;
  readonly parentId: string | null;
  readonly displayName: string;
  readonly type: CategoryType;
  readonly canBeManagedByUser: boolean;
  readonly isArchived: boolean;
}

export abstract class CategoryBudgetLockQueryPort {
  abstract lockCategoryWithParentForBudget(
    categoryId: string,
    userId: string,
    options: IRepositoryOptions,
  ): Promise<CategoryBudgetEligibilitySnapshot | null>;

  abstract lockCategoriesWithParentsForBudget(
    categoryIds: readonly string[],
    userId: string,
    options: IRepositoryOptions,
  ): Promise<Map<string, CategoryBudgetEligibilitySnapshot>>;
}
