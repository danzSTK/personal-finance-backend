import { getPostgresConstraintName, isPostgresUniqueViolation } from '@/common/utils/database-errors';
import { BudgetAlreadyExistsError, BudgetCategoryNotFoundError } from '@/modules/budgets/application/errors';
import {
  assertBudgetHierarchyLimitRespected,
  assertCategoryEligibleForBudgetMutation,
} from '@/modules/budgets/application/services/budget-hierarchy-validation.helper';
import { CreateBudgetUseCaseInput } from '@/modules/budgets/application/use-cases/create-budget/create-budget.dto';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';

const UNIQUE_BUDGET_CONSTRAINT = 'UQ_budgets_user_category_month';

@Injectable()
export class CreateBudgetUseCase {
  constructor(
    private readonly budgetRepository: IBudgetRepository,
    private readonly categoryRepository: ICategoryRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async execute(input: CreateBudgetUseCaseInput): Promise<Budget> {
    const budget = Budget.create(
      {
        userId: input.userId,
        categoryId: input.categoryId,
        yearMonth: input.yearMonth,
        limitCents: input.limitCents,
      },
      randomUUID(),
    );

    return this.dataSource.transaction(async manager => {
      const initialCategory = await this.categoryRepository.findByIdAndUserId(input.categoryId, input.userId, {
        manager,
      });
      if (!initialCategory) {
        throw new BudgetCategoryNotFoundError();
      }

      const lockIds = initialCategory.parentId ? [initialCategory.id, initialCategory.parentId] : [initialCategory.id];
      const lockedCategories = await this.categoryRepository.findByIdsAndUserIdForUpdate(lockIds, input.userId, {
        manager,
      });

      const category = lockedCategories.find(item => item.id === input.categoryId) ?? null;
      if (!category) {
        throw new BudgetCategoryNotFoundError();
      }

      if (category.parentId && category.parentId !== initialCategory.parentId) {
        await this.categoryRepository.findByIdAndUserIdForUpdate(category.parentId, input.userId, { manager });
      }

      assertCategoryEligibleForBudgetMutation(category);

      const existing = await this.budgetRepository.findByUserCategoryAndMonth(
        input.userId,
        category.id,
        input.yearMonth,
        { manager },
      );
      if (existing) {
        throw new BudgetAlreadyExistsError();
      }

      await assertBudgetHierarchyLimitRespected({
        budgetRepository: this.budgetRepository,
        userId: input.userId,
        category,
        yearMonth: input.yearMonth,
        limitCents: input.limitCents,
        manager,
      });

      try {
        return await this.budgetRepository.save(budget, { manager });
      } catch (error) {
        if (isPostgresUniqueViolation(error) && getPostgresConstraintName(error) === UNIQUE_BUDGET_CONSTRAINT) {
          throw new BudgetAlreadyExistsError();
        }

        throw error;
      }
    });
  }
}
