import { BUDGET_YEAR_MONTH_REGEX, RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { CategoryType } from '@/common/models/enums';
import { BudgetCopySameMonthError } from '@/modules/budgets/application/errors';
import {
  CopyBudgetsCopiedItem,
  CopyBudgetsSkippedItem,
  CopyBudgetsUseCaseInput,
  CopyBudgetsUseCaseOutput,
} from '@/modules/budgets/application/use-cases/copy-budgets/copy-budgets.dto';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { BudgetCopySkipReason } from '@/modules/budgets/domain/enums';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';

@Injectable()
export class CopyBudgetsUseCase {
  constructor(
    private readonly budgetRepository: IBudgetRepository,
    private readonly categoryRepository: ICategoryRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async execute(input: CopyBudgetsUseCaseInput): Promise<CopyBudgetsUseCaseOutput> {
    this.validateYearMonths(input.sourceYearMonth, input.targetYearMonth);

    return this.dataSource.transaction(async manager => {
      const initialSourceBudgets = await this.budgetRepository.listByUserAndMonth(input.userId, input.sourceYearMonth, {
        manager,
      });

      if (initialSourceBudgets.length === 0) {
        return this.buildEmptyResult(input.sourceYearMonth, input.targetYearMonth);
      }

      const initialTargetBudgets = await this.budgetRepository.listByUserAndMonth(input.userId, input.targetYearMonth, {
        manager,
      });

      const categoryById = await this.lockInvolvedCategories(
        input.userId,
        [...initialSourceBudgets, ...initialTargetBudgets],
        manager,
      );

      const sourceBudgets = await this.budgetRepository.listByUserAndMonth(input.userId, input.sourceYearMonth, {
        manager,
      });

      if (sourceBudgets.length === 0) {
        return this.buildEmptyResult(input.sourceYearMonth, input.targetYearMonth);
      }

      const targetBudgets = await this.budgetRepository.listByUserAndMonth(input.userId, input.targetYearMonth, {
        manager,
      });

      const missingCategoryIds = [...sourceBudgets, ...targetBudgets]
        .map(budget => budget.categoryId)
        .filter(categoryId => !categoryById.has(categoryId));

      if (missingCategoryIds.length > 0) {
        const extraLocked = await this.lockCategoryIdsWithParents(input.userId, missingCategoryIds, manager);
        for (const [id, category] of extraLocked.entries()) {
          categoryById.set(id, category);
        }
      }

      const effectiveTargetLimitByCategoryId = new Map<string, number>();
      const effectiveTargetChildrenSumByParentId = new Map<string, bigint>();

      for (const targetBudget of targetBudgets) {
        effectiveTargetLimitByCategoryId.set(targetBudget.categoryId, targetBudget.limitCents);
        const category = categoryById.get(targetBudget.categoryId);
        if (category && category.parentId !== null) {
          const currentSum = effectiveTargetChildrenSumByParentId.get(category.parentId) ?? 0n;
          effectiveTargetChildrenSumByParentId.set(category.parentId, currentSum + BigInt(targetBudget.limitCents));
        }
      }

      // Processa categorias raiz antes das subcategorias, ambas ordenadas deterministicamente por categoryId ASC
      const sortedSourceBudgets = [...sourceBudgets].sort((a, b) => {
        const aIsChild = categoryById.get(a.categoryId)?.parentId !== null ? 1 : 0;
        const bIsChild = categoryById.get(b.categoryId)?.parentId !== null ? 1 : 0;

        if (aIsChild !== bIsChild) {
          return aIsChild - bIsChild;
        }

        return a.categoryId.localeCompare(b.categoryId);
      });

      const rootsToSave: Budget[] = [];
      const childrenToSave: Budget[] = [];
      const copied: CopyBudgetsCopiedItem[] = [];
      const skipped: CopyBudgetsSkippedItem[] = [];
      let skippedExistingCount = 0;
      let skippedArchivedCount = 0;
      let skippedConflictCount = 0;

      for (const sourceBudget of sortedSourceBudgets) {
        const category = categoryById.get(sourceBudget.categoryId);
        const categoryDisplayName = category?.displayName ?? 'Categoria indisponível';

        if (
          !category ||
          !category.canBeManagedByUser ||
          category.type !== CategoryType.EXPENSE ||
          category.isArchived
        ) {
          skippedArchivedCount += 1;
          skipped.push({
            categoryId: sourceBudget.categoryId,
            categoryDisplayName,
            limitCents: sourceBudget.limitCents,
            reason: BudgetCopySkipReason.ARCHIVED_CATEGORY,
            message: category?.isArchived
              ? 'A categoria está arquivada e não pode receber novos orçamentos na cópia.'
              : 'A categoria não está mais disponível para receber orçamentos.',
          });
          continue;
        }

        if (effectiveTargetLimitByCategoryId.has(category.id)) {
          skippedExistingCount += 1;
          skipped.push({
            categoryId: category.id,
            categoryDisplayName,
            limitCents: sourceBudget.limitCents,
            reason: BudgetCopySkipReason.ALREADY_EXISTS,
            message: 'A categoria já possui orçamento cadastrado no mês de destino.',
          });
          continue;
        }

        if (category.parentId === null) {
          const targetChildrenSum = effectiveTargetChildrenSumByParentId.get(category.id) ?? 0n;

          if (BigInt(sourceBudget.limitCents) < targetChildrenSum) {
            skippedConflictCount += 1;
            skipped.push({
              categoryId: category.id,
              categoryDisplayName,
              limitCents: sourceBudget.limitCents,
              reason: BudgetCopySkipReason.LIMIT_BELOW_SUBCATEGORIES_SUM,
              message:
                'O limite da categoria pai na origem é menor que a soma dos orçamentos das subcategorias já existentes no mês de destino.',
            });
            continue;
          }

          const newBudget = Budget.create(
            {
              userId: input.userId,
              categoryId: category.id,
              yearMonth: input.targetYearMonth,
              limitCents: sourceBudget.limitCents,
            },
            randomUUID(),
          );

          rootsToSave.push(newBudget);
          effectiveTargetLimitByCategoryId.set(category.id, newBudget.limitCents);
          copied.push({
            id: newBudget.id,
            categoryId: newBudget.categoryId,
            categoryDisplayName,
            yearMonth: newBudget.yearMonth,
            limitCents: newBudget.limitCents,
          });
          continue;
        }

        const targetParentLimit = effectiveTargetLimitByCategoryId.get(category.parentId);
        const currentChildrenSum = effectiveTargetChildrenSumByParentId.get(category.parentId) ?? 0n;

        if (
          targetParentLimit !== undefined &&
          currentChildrenSum + BigInt(sourceBudget.limitCents) > BigInt(targetParentLimit)
        ) {
          skippedConflictCount += 1;
          skipped.push({
            categoryId: category.id,
            categoryDisplayName,
            limitCents: sourceBudget.limitCents,
            reason: BudgetCopySkipReason.PARENT_LIMIT_EXCEEDED,
            message: 'A soma das subcategorias ultrapassaria o limite da categoria pai no mês de destino.',
          });
          continue;
        }

        const newBudget = Budget.create(
          {
            userId: input.userId,
            categoryId: category.id,
            yearMonth: input.targetYearMonth,
            limitCents: sourceBudget.limitCents,
          },
          randomUUID(),
        );

        childrenToSave.push(newBudget);
        effectiveTargetLimitByCategoryId.set(category.id, newBudget.limitCents);
        effectiveTargetChildrenSumByParentId.set(category.parentId, currentChildrenSum + BigInt(newBudget.limitCents));
        copied.push({
          id: newBudget.id,
          categoryId: newBudget.categoryId,
          categoryDisplayName,
          yearMonth: newBudget.yearMonth,
          limitCents: newBudget.limitCents,
        });
      }

      if (rootsToSave.length > 0) {
        await this.budgetRepository.saveMany(rootsToSave, { manager });
      }

      if (childrenToSave.length > 0) {
        await this.budgetRepository.saveMany(childrenToSave, { manager });
      }

      return {
        object: RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT,
        sourceYearMonth: input.sourceYearMonth,
        targetYearMonth: input.targetYearMonth,
        copiedCount: copied.length,
        skippedCount: skipped.length,
        skippedExistingCount,
        skippedArchivedCount,
        skippedConflictCount,
        copied,
        skipped,
      };
    });
  }

  private validateYearMonths(sourceYearMonth: string, targetYearMonth: string): void {
    if (
      typeof sourceYearMonth !== 'string' ||
      !BUDGET_YEAR_MONTH_REGEX.test(sourceYearMonth) ||
      typeof targetYearMonth !== 'string' ||
      !BUDGET_YEAR_MONTH_REGEX.test(targetYearMonth)
    ) {
      throw new InvalidBudgetError('sourceYearMonth and targetYearMonth must be valid YYYY-MM strings.');
    }

    if (sourceYearMonth === targetYearMonth) {
      throw new BudgetCopySameMonthError();
    }
  }

  private async lockInvolvedCategories(
    userId: string,
    budgets: Budget[],
    manager: EntityManager,
  ): Promise<Map<string, Category>> {
    const allCategories = await this.categoryRepository.listByUserId(userId, true, { manager });
    const initialById = new Map(allCategories.map(category => [category.id, category]));
    const idsToLock = new Set<string>();

    for (const budget of budgets) {
      idsToLock.add(budget.categoryId);
      const parentId = initialById.get(budget.categoryId)?.parentId;
      if (parentId) {
        idsToLock.add(parentId);
      }
    }

    return this.lockCategoryIdsWithParents(userId, [...idsToLock], manager);
  }

  private async lockCategoryIdsWithParents(
    userId: string,
    categoryIds: string[],
    manager: EntityManager,
  ): Promise<Map<string, Category>> {
    if (categoryIds.length === 0) {
      return new Map();
    }

    const locked = await this.categoryRepository.findByIdsAndUserIdForUpdate(categoryIds, userId, { manager });
    const categoryById = new Map(locked.map(category => [category.id, category]));

    const missingParentIds = locked
      .map(category => category.parentId)
      .filter((parentId): parentId is string => parentId !== null && !categoryById.has(parentId));

    if (missingParentIds.length > 0) {
      const lockedParents = await this.categoryRepository.findByIdsAndUserIdForUpdate(missingParentIds, userId, {
        manager,
      });
      for (const parent of lockedParents) {
        categoryById.set(parent.id, parent);
      }
    }

    return categoryById;
  }

  private buildEmptyResult(sourceYearMonth: string, targetYearMonth: string): CopyBudgetsUseCaseOutput {
    return {
      object: RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT,
      sourceYearMonth,
      targetYearMonth,
      copiedCount: 0,
      skippedCount: 0,
      skippedExistingCount: 0,
      skippedArchivedCount: 0,
      skippedConflictCount: 0,
      copied: [],
      skipped: [],
    };
  }
}
