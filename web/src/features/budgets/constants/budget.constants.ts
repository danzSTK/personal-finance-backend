import type {
  BudgetCopySkipReason,
  BudgetPacingStatus,
} from '../types/budget.types'
import type { BudgetSortOption } from '../types/budget-ui.types'

export const BUDGET_YEAR_MONTH_REGEX = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/

export const BUDGET_API_ENDPOINTS = {
  budgets: '/budgets',
  copy: '/budgets/copy',
  byId: (id: string) => `/budgets/${id}`,
} as const

export const BUDGET_QUERY_KEYS = {
  budgets: ['budgets'] as const,
  overview: (yearMonth?: string) =>
    ['budgets', 'overview', yearMonth ?? 'current'] as const,
} as const

export const BUDGET_PACING_PRIORITY: Record<BudgetPacingStatus, number> = {
  EXCEEDED: 0,
  WARNING: 1,
  ON_TRACK: 2,
  LIMIT_REACHED: 3,
}

export const BUDGET_SORT_OPTIONS: ReadonlyArray<{
  value: BudgetSortOption
  label: string
}> = [
  { value: 'pacing', label: 'Urgência (Pacing)' },
  { value: 'category', label: 'Ordem das categorias' },
  { value: 'consumed', label: 'Maior consumo' },
]

export const BUDGET_STATUS_LABELS: Record<BudgetPacingStatus, string> = {
  EXCEEDED: 'Estourado',
  WARNING: 'Atenção',
  ON_TRACK: 'No ritmo',
  LIMIT_REACHED: 'Limite atingido',
}

export const BUDGET_COPY_SKIP_REASON_LABELS: Record<
  BudgetCopySkipReason,
  string
> = {
  ALREADY_EXISTS: 'Já existe no mês de destino',
  ARCHIVED_CATEGORY: 'Categoria arquivada',
  PARENT_LIMIT_EXCEEDED: 'Ultrapassa o teto da categoria principal',
  LIMIT_BELOW_SUBCATEGORIES_SUM: 'Abaixo da soma das subcategorias no destino',
}
