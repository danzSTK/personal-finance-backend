export type BudgetPeriodType = 'CURRENT' | 'PAST' | 'FUTURE'

export type BudgetPacingStatus =
  | 'EXCEEDED'
  | 'LIMIT_REACHED'
  | 'WARNING'
  | 'ON_TRACK'

export type BudgetCopySkipReason =
  | 'ALREADY_EXISTS'
  | 'ARCHIVED_CATEGORY'
  | 'PARENT_LIMIT_EXCEEDED'
  | 'LIMIT_BELOW_SUBCATEGORIES_SUM'

export interface BudgetCalendar {
  timezone: string
  referenceDate: string
  daysInMonth: number
  dayOfMonth: number
  remainingDays: number
  timeElapsedRatio: number
}

export interface BudgetCategoryParentProjection {
  id: string
  displayName: string
  colorToken: string | null
  iconKey: string | null
  isArchived: boolean
}

export interface BudgetCategoryProjection {
  id: string
  displayName: string
  colorToken: string | null
  iconKey: string | null
  isArchived: boolean
  parent: BudgetCategoryParentProjection | null
}

export interface BudgetOverviewItem {
  object: 'budget.item'
  id: string
  categoryId: string
  yearMonth: string
  limitCents: number
  spentEffectiveCents: number
  committedPendingCents: number
  consumedTotalCents: number
  remainingCents: number
  exceededCents: number
  consumedRatio: number
  status: BudgetPacingStatus
  dailyAllowanceCents: number | null
  transactionCount: number
  averageTicketCents: number
  subcategoriesAllocatedCents: number | null
  subcategoriesUnallocatedCents: number | null
  category: BudgetCategoryProjection
  subcategories: BudgetOverviewItem[]
  createdAt: string
  updatedAt: string
}

export interface BudgetSummaryCurrent {
  object: 'budget.summary.current'
  operationalBalanceCents: number
  reserveBalanceCents: number
  totalBudgetedCents: number
  pendingExpensesCents: number
  unspentBudgetsCents: number
  committedTotalCents: number
  safeToSpendCents: number
  pendingIncomeCents: number
  projectedSafeToSpendCents: number
}

export interface BudgetSummaryPast {
  object: 'budget.summary.past'
  totalBudgetedCents: number
  totalSpentEffectiveCents: number
  totalCommittedPendingCents: number
  totalConsumedCents: number
  totalRemainingCents: number
  totalExceededCents: number
  netVarianceCents: number
  budgetsCount: number
  exceededBudgetsCount: number
}

export interface BudgetSummaryFuture {
  object: 'budget.summary.future'
  totalBudgetedCents: number
  unspentBudgetsCents: number
  pendingExpensesCents: number
  plannedOutflowCents: number
  pendingIncomeCents: number
  plannedBalanceCents: number
}

export type BudgetSummary =
  | BudgetSummaryCurrent
  | BudgetSummaryPast
  | BudgetSummaryFuture

export interface BudgetOverviewResponse {
  object: 'budget.overview'
  yearMonth: string
  periodType: BudgetPeriodType
  calendar: BudgetCalendar
  summary: BudgetSummary
  items: BudgetOverviewItem[]
}

export interface BudgetItemResponse {
  object: 'budget.item'
  id: string
  categoryId: string
  yearMonth: string
  limitCents: number
  createdAt: string
  updatedAt: string
}

export interface CreateBudgetDto {
  categoryId: string
  yearMonth: string
  limitCents: number
}

export interface UpdateBudgetDto {
  limitCents: number
}

export interface CopyBudgetsDto {
  sourceYearMonth: string
  targetYearMonth: string
}

export interface BudgetCopyCopiedItem {
  id: string
  categoryId: string
  categoryDisplayName: string
  yearMonth: string
  limitCents: number
}

export interface BudgetCopySkippedItem {
  categoryId: string
  categoryDisplayName: string
  limitCents: number
  reason: BudgetCopySkipReason
  message: string
}

export interface BudgetCopyResultResponse {
  object: 'budget.copy_result'
  sourceYearMonth: string
  targetYearMonth: string
  copiedCount: number
  skippedCount: number
  skippedExistingCount: number
  skippedArchivedCount: number
  skippedConflictCount: number
  copied: BudgetCopyCopiedItem[]
  skipped: BudgetCopySkippedItem[]
}
