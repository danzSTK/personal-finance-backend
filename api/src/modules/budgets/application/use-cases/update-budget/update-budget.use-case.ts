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
import { CategoryBudgetLockQueryPort } from '@/modules/categories/application/ports';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class UpdateBudgetUseCase {
  constructor(
    private readonly budgetRepository: IBudgetRepository,
    private readonly categoryBudgetLockQueryPort: CategoryBudgetLockQueryPort,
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

      let category = await this.categoryBudgetLockQueryPort.lockCategoryWithParentForBudget(
        initialBudget.categoryId,
        input.userId,
        { manager },
      );
      if (!category) {
        throw new BudgetCategoryNotFoundError();
      }

      const budget = await this.budgetRepository.findByIdAndUserIdForUpdate(input.budgetId, input.userId, {
        manager,
      });
      if (!budget) {
        throw new BudgetNotFoundError();
      }

      // Se um DeleteCategoryWithMergeUseCase concorrente moveu budget.categoryId antes do lock,
      // travamos e validamos a categoria atualizada (e seu eventual pai) em ordem deterministica.
      if (budget.categoryId !== category.id) {
        const movedCategory = await this.categoryBudgetLockQueryPort.lockCategoryWithParentForBudget(
          budget.categoryId,
          input.userId,
          { manager },
        );
        if (!movedCategory) {
          throw new BudgetCategoryNotFoundError();
        }
        category = movedCategory;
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
}
