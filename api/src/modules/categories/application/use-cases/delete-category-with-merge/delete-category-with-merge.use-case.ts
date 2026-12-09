import { BudgetCategoryLifecyclePort } from '@/modules/budgets/application/ports';
import {
  CategoryHasSubcategoriesError,
  CategoryInvalidMergeError,
  CategoryMergeBudgetConflictError,
  CategoryMergeBudgetLimitExceededError,
  CategoryNotFoundError,
} from '@/modules/categories/application/errors';
import { DeleteCategoryWithMergeUseCaseInput } from '@/modules/categories/application/use-cases/delete-category-with-merge/delete-category-with-merge.dto';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

@Injectable()
export class DeleteCategoryWithMergeUseCase {
  constructor(
    private readonly categoryRepository: ICategoryRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly budgetCategoryLifecyclePort: BudgetCategoryLifecyclePort,
  ) {}

  async execute(data: DeleteCategoryWithMergeUseCaseInput): Promise<void> {
    await this.dataSource.transaction(manager => this.executeWithManager(data, manager));
    await this.categoryRepository.invalidateUserCache(data.userId, [data.categoryId]);
  }

  private async executeWithManager(data: DeleteCategoryWithMergeUseCaseInput, manager: EntityManager): Promise<void> {
    if (data.categoryId === data.targetCategoryId) {
      throw new CategoryInvalidMergeError('Target category must be different from source category.');
    }

    const initialTargetParentId = await this.budgetCategoryLifecyclePort.findTargetParentIdForLock(
      data.targetCategoryId,
      data.userId,
      { manager },
    );

    const idsToLock = initialTargetParentId
      ? [data.categoryId, data.targetCategoryId, initialTargetParentId]
      : [data.categoryId, data.targetCategoryId];

    const locked = await this.categoryRepository.findByIdsAndUserIdForUpdate(idsToLock, data.userId, { manager });

    const sourceCategory = locked.find(category => category.id === data.categoryId) ?? null;
    const targetCategory = locked.find(category => category.id === data.targetCategoryId) ?? null;

    if (targetCategory?.parentId && targetCategory.parentId !== initialTargetParentId) {
      await this.categoryRepository.findByIdAndUserIdForUpdate(targetCategory.parentId, data.userId, { manager });
    }

    if (!sourceCategory || !sourceCategory.canBeManagedByUser) {
      throw new CategoryNotFoundError();
    }

    if (
      sourceCategory.isRoot &&
      (await this.categoryRepository.hasAnyChildren(sourceCategory.id, data.userId, { manager }))
    ) {
      throw new CategoryHasSubcategoriesError('Category has subcategories and cannot be merged or deleted.');
    }

    if (!targetCategory || !targetCategory.canBeManagedByUser || targetCategory.isArchived) {
      throw new CategoryInvalidMergeError('Target category must be an active user-managed category.');
    }

    if (sourceCategory.type !== targetCategory.type) {
      throw new CategoryInvalidMergeError('Target category must have the same type as source category.');
    }

    const budgetMergeResult = await this.budgetCategoryLifecyclePort.validateAndMoveBudgetsForMerge(
      {
        userId: data.userId,
        sourceCategoryId: sourceCategory.id,
        targetCategoryId: targetCategory.id,
        targetParentId: targetCategory.parentId,
      },
      { manager },
    );

    if (!budgetMergeResult.ok) {
      if (budgetMergeResult.reason === 'SAME_MONTH_CONFLICT') {
        throw new CategoryMergeBudgetConflictError(budgetMergeResult.conflictingYearMonths);
      }

      throw new CategoryMergeBudgetLimitExceededError(budgetMergeResult.conflicts);
    }

    await this.categoryRepository.moveTransactionsToCategory(sourceCategory.id, targetCategory.id, data.userId, {
      manager,
    });
    await this.categoryRepository.delete(sourceCategory.id, sourceCategory.userId, { manager });
  }
}
