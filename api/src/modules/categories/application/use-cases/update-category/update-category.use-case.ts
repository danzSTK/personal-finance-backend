import { getPostgresConstraintName, isPostgresUniqueViolation } from '@/common/utils/database-errors';
import { applyIfDefined } from '@/common/utils/utils';
import { BudgetCategoryLifecyclePort } from '@/modules/budgets/application/ports';
import {
  CategoryHierarchyDepthExceededError,
  CategoryMoveBudgetLimitExceededError,
  CategoryNameAlreadyExistsError,
  CategoryNotFoundError,
  CategoryNotManageableApplicationError,
  CategoryParentArchivedError,
  CategoryParentNotFoundError,
  CategoryParentTypeMismatchError,
  CategoryUpdateEmptyError,
} from '@/modules/categories/application/errors';
import {
  UpdateCategoryUseCaseInput,
  UpdateCategoryUseCaseOutput,
} from '@/modules/categories/application/use-cases/update-category/update-category.dto';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { InvalidCategoryError } from '@/modules/categories/domain/errors';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const UNIQUE_ACTIVE_CATEGORY_NAME_CONSTRAINT = 'UQ_categories_user_type_name_not_archived';

@Injectable()
export class UpdateCategoryUseCase {
  constructor(
    private readonly categoryRepository: ICategoryRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly budgetCategoryLifecyclePort: BudgetCategoryLifecyclePort,
  ) {}

  async execute(data: UpdateCategoryUseCaseInput): Promise<UpdateCategoryUseCaseOutput> {
    const saved = await this.dataSource.transaction(async manager => {
      const targetParentId = data.patch.parentId;
      const shouldLockPair =
        targetParentId !== undefined && targetParentId !== null && targetParentId !== data.categoryId;

      let category: Category | null = null;
      let newParent: Category | null = null;

      if (shouldLockPair) {
        const locked = await this.categoryRepository.findByIdsAndUserIdForUpdate(
          [data.categoryId, targetParentId],
          data.userId,
          { manager },
        );
        category = locked.find(item => item.id === data.categoryId) ?? null;
        newParent = locked.find(item => item.id === targetParentId) ?? null;
      } else {
        category = await this.categoryRepository.findByIdAndUserIdForUpdate(data.categoryId, data.userId, { manager });
      }

      if (!category) {
        throw new CategoryNotFoundError();
      }

      if (!category.isEditable) {
        throw new CategoryNotManageableApplicationError('Only active user-managed categories can be updated.');
      }

      const hasAnyField = Object.values(data.patch).some(value => value !== undefined);

      if (!hasAnyField) {
        throw new CategoryUpdateEmptyError();
      }

      if (targetParentId === category.id) {
        throw new InvalidCategoryError('Category cannot be its own parent.');
      }

      const previousName = category.name;
      const previousParentId = category.parentId;
      const isChangingParent = targetParentId !== undefined && targetParentId !== category.parentId;

      if (isChangingParent && targetParentId !== null) {
        if (!newParent || !newParent.canBeManagedByUser) {
          throw new CategoryParentNotFoundError();
        }

        if (newParent.isArchived) {
          throw new CategoryParentArchivedError();
        }

        if (newParent.isSubcategory) {
          throw new CategoryHierarchyDepthExceededError('Subcategories cannot have child categories.');
        }

        if (newParent.type !== category.type) {
          throw new CategoryParentTypeMismatchError();
        }

        if (category.isRoot) {
          const hasChildren = await this.categoryRepository.hasAnyChildren(category.id, category.userId, { manager });

          if (hasChildren) {
            throw new CategoryHierarchyDepthExceededError('Cannot demote a category that already has subcategories.');
          }
        }

        const budgetValidation = await this.budgetCategoryLifecyclePort.validateMoveParentForBudgets(
          {
            userId: data.userId,
            categoryId: category.id,
            newParentId: targetParentId,
          },
          { manager },
        );

        if (!budgetValidation.ok) {
          throw new CategoryMoveBudgetLimitExceededError(budgetValidation.conflicts);
        }
      }

      applyIfDefined(data.patch.displayName, value => category.rename(value));
      applyIfDefined(data.patch.description, value => category.changeDescription(value));
      applyIfDefined(data.patch.colorToken, value => category.changeColorToken(value));
      applyIfDefined(data.patch.iconKey, value => category.changeIconKey(value));
      applyIfDefined(data.patch.includeInReports, value => category.changeIncludeInReports(value));
      applyIfDefined(data.patch.sortOrder, value => category.changeSortOrder(value));

      if (isChangingParent) {
        category.changeParentId(targetParentId);
      }

      if (category.name !== previousName || category.parentId !== previousParentId) {
        const alreadyExists = await this.categoryRepository.existsActiveByNameAndScope(
          category.userId,
          category.type,
          category.parentId,
          category.name,
          category.id,
          { manager },
        );

        if (alreadyExists) {
          throw new CategoryNameAlreadyExistsError();
        }
      }

      try {
        return await this.categoryRepository.save(category, { manager });
      } catch (error) {
        if (
          isPostgresUniqueViolation(error) &&
          getPostgresConstraintName(error) === UNIQUE_ACTIVE_CATEGORY_NAME_CONSTRAINT
        ) {
          throw new CategoryNameAlreadyExistsError();
        }

        throw error;
      }
    });

    await this.categoryRepository.invalidateUserCache(data.userId);

    return saved;
  }
}
