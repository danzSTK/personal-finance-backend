import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { CategoryBudgetEligibilitySnapshot, CategoryBudgetLockQueryPort } from '@/modules/categories/application/ports';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';

const CATEGORY_LOCK_SAVEPOINT = 'sp_category_budget_lock';
const MAX_LOCK_RETRIES = 5;
const LOCK_RETRY_EXHAUSTED_ERROR = 'Could not acquire deterministic category hierarchy lock after concurrent updates.';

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

    let expectedParentId = initialCategory.parentId;

    for (let attempt = 0; attempt < MAX_LOCK_RETRIES; attempt += 1) {
      const lockIds = expectedParentId ? [categoryId, expectedParentId] : [categoryId];
      const lockIdSet = new Set(lockIds);

      await this.beginLockSavepoint(txOptions.manager);

      const lockedCategories = await this.categoryRepository.findByIdsAndUserIdForUpdate(lockIds, userId, txOptions);
      const category = lockedCategories.find(item => item.id === categoryId) ?? null;

      if (!category) {
        await this.releaseLockSavepoint(txOptions.manager);
        return null;
      }

      if (category.parentId !== null && !lockIdSet.has(category.parentId)) {
        // Libera os row locks adquiridos fora da ordem global antes de reiniciar a trava em ordem crescente de UUID.
        await this.rollbackLockSavepoint(txOptions.manager);
        expectedParentId = category.parentId;
        continue;
      }

      await this.releaseLockSavepoint(txOptions.manager);
      return this.toSnapshot(category);
    }

    throw new Error(LOCK_RETRY_EXHAUSTED_ERROR);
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

    for (let attempt = 0; attempt < MAX_LOCK_RETRIES; attempt += 1) {
      await this.beginLockSavepoint(txOptions.manager);

      const locked = await this.categoryRepository.findByIdsAndUserIdForUpdate([...idsToLock], userId, txOptions);
      const categoryById = new Map(locked.map(category => [category.id, category]));

      const missingParentIds = [
        ...new Set(
          locked
            .map(category => category.parentId)
            .filter(
              (parentId): parentId is string =>
                parentId !== null && !idsToLock.has(parentId) && !categoryById.has(parentId),
            ),
        ),
      ];

      if (missingParentIds.length > 0) {
        await this.rollbackLockSavepoint(txOptions.manager);
        for (const parentId of missingParentIds) {
          idsToLock.add(parentId);
        }
        continue;
      }

      await this.releaseLockSavepoint(txOptions.manager);

      const snapshotsById = new Map<string, CategoryBudgetEligibilitySnapshot>();
      for (const [id, category] of categoryById.entries()) {
        snapshotsById.set(id, this.toSnapshot(category));
      }

      return snapshotsById;
    }

    throw new Error(LOCK_RETRY_EXHAUSTED_ERROR);
  }

  private async beginLockSavepoint(manager: NonNullable<IRepositoryOptions['manager']>): Promise<void> {
    await manager.query(`SAVEPOINT ${CATEGORY_LOCK_SAVEPOINT}`);
  }

  private async releaseLockSavepoint(manager: NonNullable<IRepositoryOptions['manager']>): Promise<void> {
    await manager.query(`RELEASE SAVEPOINT ${CATEGORY_LOCK_SAVEPOINT}`);
  }

  private async rollbackLockSavepoint(manager: NonNullable<IRepositoryOptions['manager']>): Promise<void> {
    await manager.query(`ROLLBACK TO SAVEPOINT ${CATEGORY_LOCK_SAVEPOINT}`);
    await manager.query(`RELEASE SAVEPOINT ${CATEGORY_LOCK_SAVEPOINT}`);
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
