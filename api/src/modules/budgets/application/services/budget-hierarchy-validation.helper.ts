import { CategoryType } from '@/common/models/enums';
import {
  BudgetCategoryArchivedError,
  BudgetCategoryIneligibleError,
  BudgetLimitBelowSubcategoriesSumError,
  BudgetParentLimitExceededError,
} from '@/modules/budgets/application/errors';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { CategoryBudgetEligibilitySnapshot } from '@/modules/categories/application/ports';
import { EntityManager } from 'typeorm';

export function assertCategoryEligibleForBudgetMutation(category: CategoryBudgetEligibilitySnapshot): void {
  if (!category.canBeManagedByUser || category.type !== CategoryType.EXPENSE) {
    throw new BudgetCategoryIneligibleError();
  }

  if (category.isArchived) {
    throw new BudgetCategoryArchivedError();
  }
}

export async function assertBudgetHierarchyLimitRespected(input: {
  budgetRepository: IBudgetRepository;
  userId: string;
  category: Pick<CategoryBudgetEligibilitySnapshot, 'id' | 'parentId'>;
  yearMonth: string;
  limitCents: number;
  excludeBudgetId?: string;
  manager: EntityManager;
}): Promise<void> {
  const { budgetRepository, userId, category, yearMonth, limitCents, excludeBudgetId, manager } = input;

  if (category.parentId === null) {
    const childrenSumCents = await budgetRepository.sumChildrenLimitsByParentAndMonth(
      userId,
      category.id,
      yearMonth,
      excludeBudgetId,
      { manager },
    );

    if (limitCents < childrenSumCents) {
      throw new BudgetLimitBelowSubcategoriesSumError({
        childrenSumCents,
        requestedLimitCents: limitCents,
        deficitCents: childrenSumCents - limitCents,
      });
    }

    return;
  }

  const parentLimitCents = await budgetRepository.findParentLimitByChildCategoryAndMonth(
    userId,
    category.parentId,
    yearMonth,
    { manager },
  );

  if (parentLimitCents === null) {
    return;
  }

  const currentChildrenSumCents = await budgetRepository.sumChildrenLimitsByParentAndMonth(
    userId,
    category.parentId,
    yearMonth,
    excludeBudgetId,
    { manager },
  );

  if (BigInt(currentChildrenSumCents) + BigInt(limitCents) > BigInt(parentLimitCents)) {
    throw new BudgetParentLimitExceededError({
      parentCategoryId: category.parentId,
      parentLimitCents,
      currentChildrenSumCents,
      requestedLimitCents: limitCents,
      availableForChildrenCents: Math.max(0, parentLimitCents - currentChildrenSumCents),
    });
  }
}
