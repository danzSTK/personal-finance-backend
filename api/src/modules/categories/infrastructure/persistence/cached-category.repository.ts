import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { RedisService } from '@/database/redis/redis.service';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import {
  ICategoryRepository,
  ListManagementCategoriesInput,
  ListManagementCategoriesOutput,
} from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { CategoryRepository } from './category.repository';

interface CachedCategory {
  id: string;
  userId: string;
  parentId: string | null;
  name: string;
  displayName: string;
  description: string | null;
  type: CategoryType;
  colorToken: ColorToken | null;
  iconKey: IconKey | null;
  isSystem: boolean;
  includeInReports: boolean;
  isArchived: boolean;
  archivedAt: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class CachedCategoryRepository implements ICategoryRepository {
  private readonly cacheTtl = 1000 * 60 * 5;

  constructor(
    private readonly categoryRepository: CategoryRepository,
    private readonly cache: RedisService,
  ) {}

  async findByIdAndUserId(categoryId: string, userId: string, options?: IRepositoryOptions): Promise<Category | null> {
    if (options?.manager) {
      return this.categoryRepository.findByIdAndUserId(categoryId, userId, { manager: options.manager });
    }

    const cacheKey = CacheKeys.categories.byId(categoryId);
    const cached = await this.cache.get<CachedCategory>(cacheKey);

    if (cached) {
      if (cached.userId !== userId) {
        return null;
      }

      return this.hydrateCategory(cached);
    }

    const category = await this.categoryRepository.findByIdAndUserId(categoryId, userId);

    if (!category) {
      return null;
    }

    await this.cache.set(cacheKey, this.serializeCategory(category), this.cacheTtl);

    return category;
  }

  async findByIdAndUserIdForUpdate(
    categoryId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<Category | null> {
    return this.categoryRepository.findByIdAndUserIdForUpdate(categoryId, userId, options);
  }

  async findByIdsAndUserIdForUpdate(
    categoryIds: string[],
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<Category[]> {
    return this.categoryRepository.findByIdsAndUserIdForUpdate(categoryIds, userId, options);
  }

  async listByUserId(userId: string, includeArchived: boolean, options?: IRepositoryOptions): Promise<Category[]> {
    if (options?.manager) {
      return this.categoryRepository.listByUserId(userId, includeArchived, { manager: options.manager });
    }

    const cacheKey = CacheKeys.categories.listByUserId(userId, includeArchived);
    const cached = await this.cache.get<CachedCategory[]>(cacheKey);

    if (cached) {
      return cached.map(category => this.hydrateCategory(category));
    }

    const categories = await this.categoryRepository.listByUserId(userId, includeArchived);
    const serializedCategories = categories.map(category => this.serializeCategory(category));

    await Promise.all([
      this.cache.set(cacheKey, serializedCategories, this.cacheTtl),
      ...serializedCategories.map(category =>
        this.cache.set(CacheKeys.categories.byId(category.id), category, this.cacheTtl),
      ),
    ]);

    return categories;
  }

  async listByUserIdAndType(
    userId: string,
    type: CategoryType,
    includeArchived: boolean,
    options?: IRepositoryOptions,
  ): Promise<Category[]> {
    if (options?.manager) {
      return this.categoryRepository.listByUserIdAndType(userId, type, includeArchived, { manager: options.manager });
    }

    const cacheKey = CacheKeys.categories.listByUserIdAndType(userId, type, includeArchived);
    const cached = await this.cache.get<CachedCategory[]>(cacheKey);

    if (cached) {
      return cached.map(category => this.hydrateCategory(category));
    }

    const categories = await this.categoryRepository.listByUserIdAndType(userId, type, includeArchived);
    const serializedCategories = categories.map(category => this.serializeCategory(category));

    await Promise.all([
      this.cache.set(cacheKey, serializedCategories, this.cacheTtl),
      ...serializedCategories.map(category =>
        this.cache.set(CacheKeys.categories.byId(category.id), category, this.cacheTtl),
      ),
    ]);

    return categories;
  }

  async listManagementCategories(
    input: ListManagementCategoriesInput,
    options?: IRepositoryOptions,
  ): Promise<ListManagementCategoriesOutput> {
    return this.categoryRepository.listManagementCategories(input, options);
  }

  async listChildrenByParentId(
    parentId: string,
    userId: string,
    includeArchived: boolean,
    options?: IRepositoryOptions,
  ): Promise<Category[]> {
    return this.categoryRepository.listChildrenByParentId(parentId, userId, includeArchived, options);
  }

  async findSubcategoryIdsByParentId(
    parentId: string,
    userId: string,
    options?: IRepositoryOptions,
  ): Promise<string[]> {
    return this.categoryRepository.findSubcategoryIdsByParentId(parentId, userId, options);
  }

  async hasActiveChildren(parentId: string, userId: string, options?: IRepositoryOptions): Promise<boolean> {
    return this.categoryRepository.hasActiveChildren(parentId, userId, options);
  }

  async hasAnyChildren(parentId: string, userId: string, options?: IRepositoryOptions): Promise<boolean> {
    return this.categoryRepository.hasAnyChildren(parentId, userId, options);
  }

  async findActiveByNameAndScope(
    userId: string,
    type: CategoryType,
    parentId: string | null,
    name: string,
    options?: IRepositoryOptions,
  ): Promise<Category | null> {
    if (options?.manager) {
      return this.categoryRepository.findActiveByNameAndScope(userId, type, parentId, name, {
        manager: options.manager,
      });
    }

    const categories = await this.listByUserIdAndType(userId, type, false);

    return categories.find(category => category.name === name && category.parentId === parentId) ?? null;
  }

  async findActiveSystemByType(
    userId: string,
    type: CategoryType,
    options?: IRepositoryOptions,
  ): Promise<Category | null> {
    if (options?.manager) {
      return this.categoryRepository.findActiveSystemByType(userId, type, { manager: options.manager });
    }

    const categories = await this.listByUserIdAndType(userId, type, false);

    return categories.find(category => category.isSystem) ?? null;
  }

  async existsActiveByNameAndScope(
    userId: string,
    type: CategoryType,
    parentId: string | null,
    name: string,
    excludeCategoryId?: string,
    options?: IRepositoryOptions,
  ): Promise<boolean> {
    if (options?.manager) {
      return this.categoryRepository.existsActiveByNameAndScope(userId, type, parentId, name, excludeCategoryId, {
        manager: options.manager,
      });
    }

    const category = await this.findActiveByNameAndScope(userId, type, parentId, name);

    if (!category) {
      return false;
    }

    return category.id !== excludeCategoryId;
  }

  async hasTransactions(categoryId: string, userId: string, options?: IRepositoryOptions): Promise<boolean> {
    return this.categoryRepository.hasTransactions(categoryId, userId, options);
  }

  async moveTransactionsToCategory(
    sourceCategoryId: string,
    targetCategoryId: string,
    userId: string,
    options?: IRepositoryOptions,
  ): Promise<void> {
    await this.categoryRepository.moveTransactionsToCategory(sourceCategoryId, targetCategoryId, userId, options);
  }

  async save(category: Category, options?: IRepositoryOptions): Promise<Category> {
    const saved = await this.categoryRepository.save(category, options);

    if (options?.manager) {
      return saved;
    }

    await this.invalidateUserCache(saved.userId);
    await this.cache.set(CacheKeys.categories.byId(saved.id), this.serializeCategory(saved), this.cacheTtl);

    return saved;
  }

  async delete(categoryId: string, userId: string, options?: IRepositoryOptions): Promise<void> {
    if (options?.manager) {
      await this.categoryRepository.delete(categoryId, userId, options);
      return;
    }

    await this.categoryRepository.delete(categoryId, userId);
    await this.invalidateUserCache(userId, [categoryId]);
  }

  async invalidateUserCache(userId: string, extraCategoryIds: string[] = []): Promise<void> {
    const categories = await this.categoryRepository.listByUserId(userId, true);
    const categoryTypes = Object.values(CategoryType);
    const categoryIds = Array.from(new Set<string>([...categories.map(category => category.id), ...extraCategoryIds]));

    await Promise.all([
      this.cache.del(CacheKeys.categories.listByUserId(userId, false)),
      this.cache.del(CacheKeys.categories.listByUserId(userId, true)),
      this.cache.del(CacheKeys.categories.legacy.listByUserId(userId, false)),
      this.cache.del(CacheKeys.categories.legacy.listByUserId(userId, true)),
      ...categoryTypes.flatMap(type => [
        this.cache.del(CacheKeys.categories.listByUserIdAndType(userId, type, false)),
        this.cache.del(CacheKeys.categories.listByUserIdAndType(userId, type, true)),
        this.cache.del(CacheKeys.categories.legacy.listByUserIdAndType(userId, type, false)),
        this.cache.del(CacheKeys.categories.legacy.listByUserIdAndType(userId, type, true)),
      ]),
      ...categoryIds.flatMap(id => [
        this.cache.del(CacheKeys.categories.byId(id)),
        this.cache.del(CacheKeys.categories.legacy.byId(id)),
      ]),
    ]);
  }

  private serializeCategory(category: Category): CachedCategory {
    return {
      id: category.id,
      userId: category.userId,
      parentId: category.parentId,
      name: category.name,
      displayName: category.displayName,
      description: category.description,
      type: category.type,
      colorToken: category.colorToken,
      iconKey: category.iconKey,
      isSystem: category.isSystem,
      includeInReports: category.includeInReports,
      isArchived: category.isArchived,
      archivedAt: category.archivedAt?.toISOString() ?? null,
      sortOrder: category.sortOrder,
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    };
  }

  private hydrateCategory(cached: CachedCategory): Category {
    return Category.reconstitute(
      {
        userId: cached.userId,
        parentId: cached.parentId ?? null,
        name: cached.name,
        displayName: cached.displayName,
        description: cached.description,
        type: cached.type,
        colorToken: cached.colorToken,
        iconKey: cached.iconKey,
        isSystem: cached.isSystem,
        includeInReports: cached.includeInReports,
        isArchived: cached.isArchived,
        archivedAt: cached.archivedAt ? new Date(cached.archivedAt) : null,
        sortOrder: cached.sortOrder,
        createdAt: new Date(cached.createdAt),
        updatedAt: new Date(cached.updatedAt),
      },
      cached.id,
    );
  }
}
