import { useQuery } from '@tanstack/react-query'
import { api } from '@/features/auth/api/auth.api'
import { shouldRetryApiQuery } from '@/shared/errors'
import {
  ACCOUNT_API_ENDPOINTS,
  ACCOUNT_QUERY_KEYS,
} from '../constants/account.constants'
import type {
  Account,
  AccountSummary,
  AccountTemplate,
  GetAccountSummaryParams,
  ListAccountsParams,
} from '../types/account.types'

export const useAccountTemplates = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: ACCOUNT_QUERY_KEYS.templates,
    queryFn: async () => {
      const { data } = await api.get<AccountTemplate[]>(
        ACCOUNT_API_ENDPOINTS.templates
      )

      return data
    },
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: (failureCount, error) => shouldRetryApiQuery(failureCount, error, 2),
  })

export const useAccounts = ({
  includeArchived = false,
  projectedUntil,
}: ListAccountsParams = {}) =>
  useQuery({
    queryKey: ACCOUNT_QUERY_KEYS.list({ includeArchived, projectedUntil }),
    queryFn: async () => {
      const { data } = await api.get<Account[]>(
        ACCOUNT_API_ENDPOINTS.accounts,
        {
          params: { includeArchived, projectedUntil },
        }
      )

      return data
    },
    staleTime: 30 * 1000,
    retry: (failureCount, error) => shouldRetryApiQuery(failureCount, error, 2),
  })

export const useAccountSummary = ({
  includeArchived = false,
  includeExcludedFromTotal = false,
  projectedUntil,
}: GetAccountSummaryParams = {}) =>
  useQuery({
    queryKey: ACCOUNT_QUERY_KEYS.summary({
      includeArchived,
      includeExcludedFromTotal,
      projectedUntil,
    }),
    queryFn: async () => {
      const { data } = await api.get<AccountSummary>(
        ACCOUNT_API_ENDPOINTS.summary,
        {
          params: {
            includeArchived,
            includeExcludedFromTotal,
            projectedUntil,
          },
        }
      )

      return data
    },
    staleTime: 30 * 1000,
    retry: (failureCount, error) => shouldRetryApiQuery(failureCount, error, 2),
  })
