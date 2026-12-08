import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { CategoryBudgetEligibilitySnapshot, CategoryBudgetLockQueryPort } from '@/modules/categories/application/ports';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';

@Injectable()
export class CategoryBudgetLockQueryAdapter implements CategoryBudgetLockQueryPort {
  constructor(private readonly categoryRepository: ICategoryRepository) {}

  async lockCategoryWithParentForBudget(
    categoryId: string,
    userId: string,
    options: IRepositoryOptions,
  ): Promise<CategoryBudgetEligibilitySnapshot | null> {
    const txOptions = this.requireTransactionalOptions(options);

    const initialCategory = await this.categoryRepository.findByIdAndUserId(categoryId, userId, txOptions);
    if (!initialCategory) {
      return null;
    }

    const lockIds = initialCategory.parentId ? [initialCategory.id, initialCategory.parentId] : [initialCategory.id];
    const lockedCategories = await this.categoryRepository.findByIdsAndUserIdForUpdate(lockIds, userId, txOptions);

    const category = lockedCategories.find(item => item.id === categoryId) ?? null;
    if (!category) {
      return null;
    }

    if (category.parentId && category.parentId !== initialCategory.parentId) {
      await this.categoryRepository.findByIdAndUserIdForUpdate(category.parentId, userId, txOptions);
    }

    return this.toSnapshot(category);
  }

  async lockCategoriesWithParentsForBudget(
    categoryIds: readonly string[],
    userId: string,
    options: IRepositoryOptions,
  ): Promise<Map<string, CategoryBudgetEligibilitySnapshot>> {
    const txOptions = this.requireTransactionalOptions(options);
    const uniqueIds = [...new Set(categoryIds)];

    if (uniqueIds.length === 0) {
      return new Map();
    }

    const allCategories = await this.categoryRepository.listByUserId(userId, true, txOptions);
    const initialById = new Map(allCategories.map(category => [category.id, category]));
    const idsToLock = new Set<string>();

    for (const categoryId of uniqueIds) {
      idsToLock.add(categoryId);
      const parentId = initialById.get(categoryId)?.parentId;
      if (parentId) {
        idsToLock.add(parentId);
      }
    }

    const locked = await this.categoryRepository.findByIdsAndUserIdForUpdate([...idsToLock], userId, txOptions);
    const categoryById = new Map(locked.map(category => [category.id, category]));

    const missingParentIds = [
      ...new Set(
        locked
          .map(category => category.parentId)
          .filter((parentId): parentId is string => parentId !== null && !categoryById.has(parentId)),
      ),
    ];

    if (missingParentIds.length > 0) {
      const lockedParents = await this.categoryRepository.findByIdsAndUserIdForUpdate(
        missingParentIds,
        userId,
        txOptions,
      );
      for (const parent of lockedParents) {
        categoryById.set(parent.id, parent);
      }
    }

    const snapshotsById = new Map<string, CategoryBudgetEligibilitySnapshot>();
    for (const [id, category] of categoryById.entries()) {
      snapshotsById.set(id, this.toSnapshot(category));
    }

    return snapshotsById;
  }

  private requireTransactionalOptions(options: IRepositoryOptions): Required<IRepositoryOptions> {
    if (!options.manager) {
      throw new Error('CategoryBudgetLockQueryAdapter requires options.manager to acquire pessimistic locks.');
    }

    return { manager: options.manager };
  }

  private toSnapshot(category: Category): CategoryBudgetEligibilitySnapshot {
    return {
      id: category.id,
      parentId: category.parentId,
      displayName: category.displayName,
      type: category.type,
      canBeManagedByUser: category.canBeManagedByUser,
      isArchived: category.isArchived,
    };
  }
}
