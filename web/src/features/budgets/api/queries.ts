import { useQuery } from '@tanstack/react-query'
import { api } from '@/features/auth/api/auth.api'
import { shouldRetryApiQuery } from '@/shared/errors'
import {
  BUDGET_API_ENDPOINTS,
  BUDGET_QUERY_KEYS,
} from '../constants/budget.constants'
import type { BudgetOverviewResponse } from '../types/budget.types'

export interface UseBudgetsOverviewOptions {
  enabled?: boolean
}

export const fetchBudgetsOverview = async (
  yearMonth?: string
): Promise<BudgetOverviewResponse> => {
  const { data } = await api.get<BudgetOverviewResponse>(
    BUDGET_API_ENDPOINTS.budgets,
    yearMonth ? { params: { yearMonth } } : undefined
  )

  return data
}

export const useBudgetsOverview = (
  yearMonth?: string,
  options?: UseBudgetsOverviewOptions
) =>
  useQuery({
    queryKey: BUDGET_QUERY_KEYS.overview(yearMonth),
    enabled: options?.enabled ?? true,
    queryFn: () => fetchBudgetsOverview(yearMonth),
    staleTime: 30 * 1000,
    retry: (failureCount, error) => shouldRetryApiQuery(failureCount, error, 2),
  })
