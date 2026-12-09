import { CategoryType } from '@/common/models/enums';
import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { Category } from '../entities/category.entity';

export interface ListManagementCategoriesInput {
  userId: string;
  includeArchived: boolean;
  type?: CategoryType;
  search?: string;
  normalizedSearch?: string | null;
  page: number;
  limit: number;
}

export interface CategoryTreeItem {
  category: Category;
  children: Category[];
}

export interface ListManagementCategoriesOutput {
  items: CategoryTreeItem[];
  total: number;
}

export abstract class ICategoryRepository {
  abstract findByIdAndUserId(
    categoryId: string,
    userId: string,
    options?: IRepositoryOptions,
  ): Promise<Category | null>;
  abstract findByIdAndUserIdForUpdate(
    categoryId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<Category | null>;
  abstract findByIdsAndUserIdForUpdate(
    categoryIds: string[],
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<Category[]>;
  abstract listByUserId(userId: string, includeArchived: boolean, options?: IRepositoryOptions): Promise<Category[]>;
  abstract listByUserIdAndType(
    userId: string,
    type: CategoryType,
    includeArchived: boolean,
    options?: IRepositoryOptions,
  ): Promise<Category[]>;
  abstract listManagementCategories(
    input: ListManagementCategoriesInput,
    options?: IRepositoryOptions,
  ): Promise<ListManagementCategoriesOutput>;
  abstract listChildrenByParentId(
    parentId: string,
    userId: string,
    includeArchived: boolean,
    options?: IRepositoryOptions,
  ): Promise<Category[]>;
  abstract findSubcategoryIdsByParentId(
    parentId: string,
    userId: string,
    options?: IRepositoryOptions,
  ): Promise<string[]>;
  abstract hasActiveChildren(parentId: string, userId: string, options?: IRepositoryOptions): Promise<boolean>;
  abstract hasAnyChildren(parentId: string, userId: string, options?: IRepositoryOptions): Promise<boolean>;
  abstract findActiveByNameAndScope(
    userId: string,
    type: CategoryType,
    parentId: string | null,
    name: string,
    options?: IRepositoryOptions,
  ): Promise<Category | null>;
  abstract findActiveSystemByType(
    userId: string,
    type: CategoryType,
    options?: IRepositoryOptions,
  ): Promise<Category | null>;
  abstract existsActiveByNameAndScope(
    userId: string,
    type: CategoryType,
    parentId: string | null,
    name: string,
    excludeCategoryId?: string,
    options?: IRepositoryOptions,
  ): Promise<boolean>;
  abstract hasTransactions(categoryId: string, userId: string, options?: IRepositoryOptions): Promise<boolean>;
  abstract moveTransactionsToCategory(
    sourceCategoryId: string,
    targetCategoryId: string,
    userId: string,
    options?: IRepositoryOptions,
  ): Promise<void>;
  abstract save(category: Category, options?: IRepositoryOptions): Promise<Category>;
  abstract delete(categoryId: string, userId: string, options?: IRepositoryOptions): Promise<void>;
  abstract invalidateUserCache(userId: string, extraCategoryIds?: string[]): Promise<void>;
}
