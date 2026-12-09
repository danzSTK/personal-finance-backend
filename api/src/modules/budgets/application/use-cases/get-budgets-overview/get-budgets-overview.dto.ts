import { RESPONSE_OBJECT_TYPES, SupportedUserTimezone } from '@/common/models/constants';
import { ColorToken, IconKey } from '@/common/models/enums';
import { BudgetPacingStatus, BudgetPeriodType } from '@/modules/budgets/domain/enums';

export interface GetBudgetsOverviewUseCaseInput {
  userId: string;
  timezone: SupportedUserTimezone;
  yearMonth?: string;
  now?: Date;
}

export interface BudgetOverviewCalendarOutput {
  timezone: SupportedUserTimezone;
  referenceDate: string;
  daysInMonth: number;
  dayOfMonth: number;
  remainingDays: number;
  timeElapsedRatio: number;
}

export interface BudgetOverviewCategoryParentProjection {
  id: string;
  displayName: string;
  colorToken: ColorToken | null;
  iconKey: IconKey | null;
  isArchived: boolean;
}

export interface BudgetOverviewCategoryProjection {
  id: string;
  displayName: string;
  colorToken: ColorToken | null;
  iconKey: IconKey | null;
  isArchived: boolean;
  parent: BudgetOverviewCategoryParentProjection | null;
}

export interface BudgetOverviewItemOutput {
  object: typeof RESPONSE_OBJECT_TYPES.BUDGET_ITEM;
  id: string;
  categoryId: string;
  yearMonth: string;
  limitCents: number;
  spentEffectiveCents: number;
  committedPendingCents: number;
  consumedTotalCents: number;
  remainingCents: number;
  exceededCents: number;
  consumedRatio: number;
  status: BudgetPacingStatus;
  dailyAllowanceCents: number | null;
  transactionCount: number;
  averageTicketCents: number;
  subcategoriesAllocatedCents: number | null;
  subcategoriesUnallocatedCents: number | null;
  category: BudgetOverviewCategoryProjection;
  subcategories: BudgetOverviewItemOutput[];
  createdAt: Date;
  updatedAt: Date;
}

export interface BudgetSummaryCurrentOutput {
  object: typeof RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT;
  operationalBalanceCents: number;
  reserveBalanceCents: number;
  totalBudgetedCents: number;
  pendingExpensesCents: number;
  unspentBudgetsCents: number;
  committedTotalCents: number;
  safeToSpendCents: number;
  pendingIncomeCents: number;
  projectedSafeToSpendCents: number;
}

export interface BudgetSummaryPastOutput {
  object: typeof RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST;
  totalBudgetedCents: number;
  totalSpentEffectiveCents: number;
  totalCommittedPendingCents: number;
  totalConsumedCents: number;
  totalRemainingCents: number;
  totalExceededCents: number;
  netVarianceCents: number;
  budgetsCount: number;
  exceededBudgetsCount: number;
}

export interface BudgetSummaryFutureOutput {
  object: typeof RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_FUTURE;
  totalBudgetedCents: number;
  unspentBudgetsCents: number;
  pendingExpensesCents: number;
  plannedOutflowCents: number;
  pendingIncomeCents: number;
  plannedBalanceCents: number;
}

export type BudgetOverviewSummaryOutput =
  | BudgetSummaryCurrentOutput
  | BudgetSummaryPastOutput
  | BudgetSummaryFutureOutput;

export interface GetBudgetsOverviewUseCaseOutput {
  object: typeof RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW;
  yearMonth: string;
  periodType: BudgetPeriodType;
  calendar: BudgetOverviewCalendarOutput;
  summary: BudgetOverviewSummaryOutput;
  items: BudgetOverviewItemOutput[];
}
