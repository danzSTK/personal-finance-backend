import { BUDGET_LIMIT_CENTS_MAX, BUDGET_LIMIT_CENTS_MIN } from '@/common/models/constants';
import { BudgetCategoryNotFoundError, BudgetNotFoundError } from '@/modules/budgets/application/errors';
import {
  assertBudgetHierarchyLimitRespected,
  assertCategoryEligibleForBudgetMutation,
} from '@/modules/budgets/application/services/budget-hierarchy-validation.helper';
import { UpdateBudgetUseCaseInput } from '@/modules/budgets/application/use-cases/update-budget/update-budget.dto';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

@Injectable()
export class UpdateBudgetUseCase {
  constructor(
    private readonly budgetRepository: IBudgetRepository,
    private readonly categoryRepository: ICategoryRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async execute(input: UpdateBudgetUseCaseInput): Promise<Budget> {
    if (
      !Number.isSafeInteger(input.limitCents) ||
      input.limitCents < BUDGET_LIMIT_CENTS_MIN ||
      input.limitCents > BUDGET_LIMIT_CENTS_MAX
    ) {
      throw new InvalidBudgetError(
        `Budget limitCents must be a safe integer between ${BUDGET_LIMIT_CENTS_MIN} and ${BUDGET_LIMIT_CENTS_MAX}.`,
      );
    }

    return this.dataSource.transaction(async manager => {
      const initialBudget = await this.budgetRepository.findByIdAndUserId(input.budgetId, input.userId, { manager });
      if (!initialBudget) {
        throw new BudgetNotFoundError();
      }

      let category = await this.lockCategoryWithParent(initialBudget.categoryId, input.userId, manager);

      const budget = await this.budgetRepository.findByIdAndUserIdForUpdate(input.budgetId, input.userId, {
        manager,
      });
      if (!budget) {
        throw new BudgetNotFoundError();
      }

      // Se um DeleteCategoryWithMergeUseCase concorrente moveu budget.categoryId antes do lock,
      // travamos e validamos a categoria atualizada (e seu eventual pai) em ordem deterministica.
      if (budget.categoryId !== category.id) {
        category = await this.lockCategoryWithParent(budget.categoryId, input.userId, manager);
      }

      assertCategoryEligibleForBudgetMutation(category);

      await assertBudgetHierarchyLimitRespected({
        budgetRepository: this.budgetRepository,
        userId: input.userId,
        category,
        yearMonth: budget.yearMonth,
        limitCents: input.limitCents,
        excludeBudgetId: budget.id,
        manager,
      });

      budget.changeLimit(input.limitCents);

      return this.budgetRepository.save(budget, { manager });
    });
  }

  private async lockCategoryWithParent(categoryId: string, userId: string, manager: EntityManager): Promise<Category> {
    const initialCategory = await this.categoryRepository.findByIdAndUserId(categoryId, userId, {
      manager,
    });
    if (!initialCategory) {
      throw new BudgetCategoryNotFoundError();
    }

    const lockIds = initialCategory.parentId ? [initialCategory.id, initialCategory.parentId] : [initialCategory.id];
    const lockedCategories = await this.categoryRepository.findByIdsAndUserIdForUpdate(lockIds, userId, {
      manager,
    });

    const category = lockedCategories.find(item => item.id === categoryId) ?? null;
    if (!category) {
      throw new BudgetCategoryNotFoundError();
    }

    if (category.parentId && category.parentId !== initialCategory.parentId) {
      await this.categoryRepository.findByIdAndUserIdForUpdate(category.parentId, userId, { manager });
    }

    return category;
  }
}
