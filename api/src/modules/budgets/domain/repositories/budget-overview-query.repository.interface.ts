import { ColorToken, IconKey } from '@/common/models/enums';
import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';

export interface BudgetOverviewRow {
  budgetId: string;
  categoryId: string;
  yearMonth: string;
  limitCents: number;
  createdAt: Date;
  updatedAt: Date;
  categoryDisplayName: string;
  categoryColorToken: ColorToken | null;
  categoryIconKey: IconKey | null;
  categoryIsArchived: boolean;
  categorySortOrder: number;
  parentId: string | null;
  parentDisplayName: string | null;
  parentColorToken: ColorToken | null;
  parentIconKey: IconKey | null;
  parentIsArchived: boolean | null;
}

export interface CategoryMonthlyConsumptionRow {
  categoryId: string;
  parentId: string | null;
  spentEffectiveCents: number;
  committedPendingCents: number;
  transactionCount: number;
}

export interface OperationalCashSnapshot {
  operationalBalanceCents: number;
  reserveBalanceCents: number;
  pendingExpensesCents: number;
  pendingIncomeCents: number;
}

export interface FuturePendingSnapshot {
  pendingExpensesCents: number;
  pendingIncomeCents: number;
}

export interface ListCategoryMonthlyConsumptionInput {
  userId: string;
  monthStart: string;
  monthEnd: string;
  budgetedCategoryIds: string[];
  budgetedRootCategoryIds: string[];
}

export interface GetFuturePendingSnapshotInput {
  userId: string;
  monthStart: string;
  monthEnd: string;
}

export abstract class IBudgetOverviewQueryRepository {
  abstract listBudgetsWithCategoriesByMonth(
    userId: string,
    yearMonth: string,
    options?: IRepositoryOptions,
  ): Promise<BudgetOverviewRow[]>;

  abstract listCategoryMonthlyConsumption(
    input: ListCategoryMonthlyConsumptionInput,
    options?: IRepositoryOptions,
  ): Promise<CategoryMonthlyConsumptionRow[]>;

  abstract getOperationalCashSnapshot(
    userId: string,
    monthEnd: string,
    options?: IRepositoryOptions,
  ): Promise<OperationalCashSnapshot>;

  abstract getFuturePendingSnapshot(
    input: GetFuturePendingSnapshotInput,
    options?: IRepositoryOptions,
  ): Promise<FuturePendingSnapshot>;
}
