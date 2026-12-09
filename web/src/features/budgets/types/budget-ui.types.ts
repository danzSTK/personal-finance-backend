import type { BudgetOverviewItem, BudgetPacingStatus } from './budget.types'

export type BudgetSortOption = 'pacing' | 'category' | 'consumed'

export type BudgetStatusFilter = 'ALL' | BudgetPacingStatus

export type BudgetSheetState =
  | null
  | {
      mode: 'create'
      initialParentCategoryId?: string | null
      preselectedCategoryId?: string | null
    }
  | {
      mode: 'edit'
      item: BudgetOverviewItem
    }

export type BudgetDeleteState = null | {
  item: BudgetOverviewItem
}
