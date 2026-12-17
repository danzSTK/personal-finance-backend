import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import {
  BudgetOverviewItemOutput,
  BudgetOverviewSummaryOutput,
  GetBudgetsOverviewUseCaseInput,
  GetBudgetsOverviewUseCaseOutput,
} from '@/modules/budgets/application/use-cases/get-budgets-overview/get-budgets-overview.dto';
import { BudgetPacingStatus, BudgetPeriodType } from '@/modules/budgets/domain/enums';
import { BudgetAmountOutOfRangeError } from '@/modules/budgets/domain/errors';
import {
  BudgetOverviewRow,
  CategoryMonthlyConsumptionRow,
  IBudgetOverviewQueryRepository,
} from '@/modules/budgets/domain/repositories';
import {
  BudgetCalendarContext,
  computeBudgetMetrics,
  resolveBudgetCalendar,
  safeAddCents,
  safeSubtractCents,
  safeSumCents,
} from '@/modules/budgets/domain/services';
import { AggregateAmountOutOfRangeError } from '@/shared/application';
import { Injectable } from '@nestjs/common';

interface ConsumptionAccumulator {
  spentEffectiveCents: number;
  committedPendingCents: number;
  transactionCount: number;
}

const EMPTY_CONSUMPTION: ConsumptionAccumulator = {
  spentEffectiveCents: 0,
  committedPendingCents: 0,
  transactionCount: 0,
};

@Injectable()
export class GetBudgetsOverviewUseCase {
  constructor(private readonly overviewQueryRepository: IBudgetOverviewQueryRepository) {}

  async execute(input: GetBudgetsOverviewUseCaseInput): Promise<GetBudgetsOverviewUseCaseOutput> {
    try {
      return await this.buildOverview(input);
    } catch (error) {
      // Soma agregada fora do inteiro seguro é limite de dados (422), não orçamento inválido.
      if (error instanceof BudgetAmountOutOfRangeError) {
        throw new AggregateAmountOutOfRangeError();
      }

      throw error;
    }
  }

  private async buildOverview(input: GetBudgetsOverviewUseCaseInput): Promise<GetBudgetsOverviewUseCaseOutput> {
    const calendar = resolveBudgetCalendar({
      yearMonth: input.yearMonth,
      timezone: input.timezone,
      now: input.now,
    });

    const rows = await this.overviewQueryRepository.listBudgetsWithCategoriesByMonth(input.userId, calendar.yearMonth);

    const allCategoryIds = rows.map(row => row.categoryId);
    const rootCategoryIds = rows.filter(row => row.parentId === null).map(row => row.categoryId);

    const consumptionRows =
      rows.length > 0
        ? await this.overviewQueryRepository.listCategoryMonthlyConsumption({
            userId: input.userId,
            monthStart: calendar.monthStart,
            monthEnd: calendar.monthEnd,
            budgetedCategoryIds: allCategoryIds,
            budgetedRootCategoryIds: rootCategoryIds,
          })
        : [];

    const { directByCategoryId, subtreeByRootCategoryId } = this.aggregateConsumption(consumptionRows);
    const { items, allItems } = this.buildOverviewItems(rows, directByCategoryId, subtreeByRootCategoryId, calendar);

    const summary = await this.buildSummary(input.userId, calendar, items, allItems);

    return {
      object: RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW,
      yearMonth: calendar.yearMonth,
      periodType: calendar.periodType,
      calendar: {
        timezone: calendar.timezone,
        referenceDate: calendar.referenceDate,
        daysInMonth: calendar.daysInMonth,
        dayOfMonth: calendar.dayOfMonth,
        remainingDays: calendar.remainingDays,
        timeElapsedRatio: calendar.timeElapsedRatio,
      },
      summary,
      items,
    };
  }

  private aggregateConsumption(consumptionRows: CategoryMonthlyConsumptionRow[]): {
    directByCategoryId: Map<string, ConsumptionAccumulator>;
    subtreeByRootCategoryId: Map<string, ConsumptionAccumulator>;
  } {
    const directByCategoryId = new Map<string, ConsumptionAccumulator>();
    const subtreeByRootCategoryId = new Map<string, ConsumptionAccumulator>();

    for (const row of consumptionRows) {
      this.addToAccumulator(directByCategoryId, row.categoryId, row);

      const rootCategoryId = row.parentId ?? row.categoryId;
      this.addToAccumulator(subtreeByRootCategoryId, rootCategoryId, row);
    }

    return { directByCategoryId, subtreeByRootCategoryId };
  }

  private addToAccumulator(
    targetMap: Map<string, ConsumptionAccumulator>,
    key: string,
    row: CategoryMonthlyConsumptionRow,
  ): void {
    const existing = targetMap.get(key);

    if (!existing) {
      targetMap.set(key, {
        spentEffectiveCents: row.spentEffectiveCents,
        committedPendingCents: row.committedPendingCents,
        transactionCount: row.transactionCount,
      });
      return;
    }

    existing.spentEffectiveCents = safeAddCents(
      existing.spentEffectiveCents,
      row.spentEffectiveCents,
      'spentEffectiveCents',
    );
    existing.committedPendingCents = safeAddCents(
      existing.committedPendingCents,
      row.committedPendingCents,
      'committedPendingCents',
    );
    existing.transactionCount = safeAddCents(existing.transactionCount, row.transactionCount, 'transactionCount');
  }

  private buildOverviewItems(
    rows: BudgetOverviewRow[],
    directByCategoryId: Map<string, ConsumptionAccumulator>,
    subtreeByRootCategoryId: Map<string, ConsumptionAccumulator>,
    calendar: BudgetCalendarContext,
  ): { items: BudgetOverviewItemOutput[]; allItems: BudgetOverviewItemOutput[] } {
    const budgetedRootIds = new Set(rows.filter(row => row.parentId === null).map(row => row.categoryId));
    const childrenByParentId = new Map<string, BudgetOverviewItemOutput[]>();
    const allItems: BudgetOverviewItemOutput[] = [];

    for (const row of rows) {
      if (row.parentId === null) {
        continue;
      }

      const consumption = directByCategoryId.get(row.categoryId) ?? EMPTY_CONSUMPTION;
      const metrics = computeBudgetMetrics({
        limitCents: row.limitCents,
        spentEffectiveCents: consumption.spentEffectiveCents,
        committedPendingCents: consumption.committedPendingCents,
        transactionCount: consumption.transactionCount,
        calendar,
      });

      const childItem: BudgetOverviewItemOutput = {
        object: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
        id: row.budgetId,
        categoryId: row.categoryId,
        yearMonth: row.yearMonth,
        limitCents: row.limitCents,
        ...metrics,
        subcategoriesAllocatedCents: null,
        subcategoriesUnallocatedCents: null,
        category: {
          id: row.categoryId,
          displayName: row.categoryDisplayName,
          colorToken: row.categoryColorToken,
          iconKey: row.categoryIconKey,
          isArchived: row.categoryIsArchived,
          parent: {
            id: row.parentId,
            displayName: row.parentDisplayName ?? '',
            colorToken: row.parentColorToken,
            iconKey: row.parentIconKey,
            isArchived: Boolean(row.parentIsArchived),
          },
        },
        subcategories: [],
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };

      allItems.push(childItem);

      if (budgetedRootIds.has(row.parentId)) {
        const siblings = childrenByParentId.get(row.parentId) ?? [];
        siblings.push(childItem);
        childrenByParentId.set(row.parentId, siblings);
      }
    }

    const childItemByBudgetId = new Map(allItems.map(item => [item.id, item]));
    const items: BudgetOverviewItemOutput[] = [];

    for (const row of rows) {
      if (row.parentId !== null) {
        if (!budgetedRootIds.has(row.parentId)) {
          const orphanParentSubcategory = childItemByBudgetId.get(row.budgetId);
          if (orphanParentSubcategory) {
            items.push(orphanParentSubcategory);
          }
        }
        continue;
      }

      const consumption = subtreeByRootCategoryId.get(row.categoryId) ?? EMPTY_CONSUMPTION;
      const metrics = computeBudgetMetrics({
        limitCents: row.limitCents,
        spentEffectiveCents: consumption.spentEffectiveCents,
        committedPendingCents: consumption.committedPendingCents,
        transactionCount: consumption.transactionCount,
        calendar,
      });

      const subcategories = childrenByParentId.get(row.categoryId) ?? [];
      const subcategoriesAllocatedCents = safeSumCents(
        subcategories.map(sub => sub.limitCents),
        'subcategoriesAllocatedCents',
      );
      const subcategoriesUnallocatedCents = safeSubtractCents(
        row.limitCents,
        subcategoriesAllocatedCents,
        'subcategoriesUnallocatedCents',
      );

      const rootItem: BudgetOverviewItemOutput = {
        object: RESPONSE_OBJECT_TYPES.BUDGET_ITEM,
        id: row.budgetId,
        categoryId: row.categoryId,
        yearMonth: row.yearMonth,
        limitCents: row.limitCents,
        ...metrics,
        subcategoriesAllocatedCents,
        subcategoriesUnallocatedCents,
        category: {
          id: row.categoryId,
          displayName: row.categoryDisplayName,
          colorToken: row.categoryColorToken,
          iconKey: row.categoryIconKey,
          isArchived: row.categoryIsArchived,
          parent: null,
        },
        subcategories,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };

      allItems.push(rootItem);
      items.push(rootItem);
    }

    return { items, allItems };
  }

  private async buildSummary(
    userId: string,
    calendar: BudgetCalendarContext,
    topLevelEnvelopes: BudgetOverviewItemOutput[],
    allItems: BudgetOverviewItemOutput[],
  ): Promise<BudgetOverviewSummaryOutput> {
    const totalBudgetedCents = safeSumCents(
      topLevelEnvelopes.map(item => item.limitCents),
      'totalBudgetedCents',
    );
    const unspentBudgetsCents = safeSumCents(
      topLevelEnvelopes.map(item => item.remainingCents),
      'unspentBudgetsCents',
    );

    if (calendar.periodType === BudgetPeriodType.CURRENT) {
      const snapshot = await this.overviewQueryRepository.getOperationalCashSnapshot(userId, calendar.monthEnd);
      const committedTotalCents = safeAddCents(
        snapshot.pendingExpensesCents,
        unspentBudgetsCents,
        'committedTotalCents',
      );
      const safeToSpendCents = safeSubtractCents(
        snapshot.operationalBalanceCents,
        committedTotalCents,
        'safeToSpendCents',
      );
      const projectedSafeToSpendCents = safeAddCents(
        safeToSpendCents,
        snapshot.pendingIncomeCents,
        'projectedSafeToSpendCents',
      );

      return {
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
        operationalBalanceCents: snapshot.operationalBalanceCents,
        reserveBalanceCents: snapshot.reserveBalanceCents,
        totalBudgetedCents,
        pendingExpensesCents: snapshot.pendingExpensesCents,
        unspentBudgetsCents,
        committedTotalCents,
        safeToSpendCents,
        pendingIncomeCents: snapshot.pendingIncomeCents,
        projectedSafeToSpendCents,
      };
    }

    if (calendar.periodType === BudgetPeriodType.PAST) {
      const totalSpentEffectiveCents = safeSumCents(
        topLevelEnvelopes.map(item => item.spentEffectiveCents),
        'totalSpentEffectiveCents',
      );
      const totalCommittedPendingCents = safeSumCents(
        topLevelEnvelopes.map(item => item.committedPendingCents),
        'totalCommittedPendingCents',
      );
      const totalConsumedCents = safeAddCents(
        totalSpentEffectiveCents,
        totalCommittedPendingCents,
        'totalConsumedCents',
      );
      const totalRemainingCents = unspentBudgetsCents;
      const totalExceededCents = safeSumCents(
        topLevelEnvelopes.map(item => item.exceededCents),
        'totalExceededCents',
      );
      const netVarianceCents = safeSubtractCents(totalBudgetedCents, totalConsumedCents, 'netVarianceCents');
      const budgetsCount = allItems.length;
      const exceededBudgetsCount = allItems.filter(item => item.status === BudgetPacingStatus.EXCEEDED).length;

      return {
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST,
        totalBudgetedCents,
        totalSpentEffectiveCents,
        totalCommittedPendingCents,
        totalConsumedCents,
        totalRemainingCents,
        totalExceededCents,
        netVarianceCents,
        budgetsCount,
        exceededBudgetsCount,
      };
    }

    const snapshot = await this.overviewQueryRepository.getFuturePendingSnapshot({
      userId,
      monthStart: calendar.monthStart,
      monthEnd: calendar.monthEnd,
    });
    const plannedOutflowCents = safeAddCents(snapshot.pendingExpensesCents, unspentBudgetsCents, 'plannedOutflowCents');
    const plannedBalanceCents = safeSubtractCents(
      snapshot.pendingIncomeCents,
      plannedOutflowCents,
      'plannedBalanceCents',
    );

    return {
      object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_FUTURE,
      totalBudgetedCents,
      unspentBudgetsCents,
      pendingExpensesCents: snapshot.pendingExpensesCents,
      plannedOutflowCents,
      pendingIncomeCents: snapshot.pendingIncomeCents,
      plannedBalanceCents,
    };
  }
}
