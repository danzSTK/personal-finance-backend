import { useQuery } from '@tanstack/react-query'
import { api } from '@/features/auth/api/auth.api'
import { shouldRetryApiQuery } from '@/shared/errors'
import {
  TRANSACTION_API_ENDPOINTS,
  TRANSACTION_QUERY_KEYS,
} from '../constants/transaction.constants'
import type {
  ListTransactionsParams,
  Transaction,
  TransactionListResponse,
  TransactionType,
} from '../types/transaction.types'

interface UseTransactionsOptions {
  enabled?: boolean
  /** Mantém a resposta anterior visível quando só a busca (e a página) mudou. */
  keepPreviousOnSearch?: boolean
}

export const useTransactions = (
  params: ListTransactionsParams,
  options: UseTransactionsOptions = {}
) =>
  useQuery({
    queryKey: TRANSACTION_QUERY_KEYS.list(params),
    enabled: options.enabled ?? true,
    placeholderData: options.keepPreviousOnSearch
      ? (previousData, previousQuery) =>
          previousQuery &&
          isSearchOnlyChange(previousQuery.queryKey[2] as typeof params, params)
            ? previousData
            : undefined
      : undefined,
    queryFn: async () => {
      const { data } = await api.get<TransactionListResponse>(
        TRANSACTION_API_ENDPOINTS.transactions,
        { params: compactParams(params) }
      )

      return data
    },
    staleTime: 30 * 1000,
    retry: (failureCount, error) => shouldRetryApiQuery(failureCount, error, 2),
  })
const isSearchOnlyChange = (
  previous: ListTransactionsParams,
  next: ListTransactionsParams
): boolean => {
  if ((previous.search ?? '') === (next.search ?? '')) return false

  const keys = new Set([...Object.keys(previous), ...Object.keys(next)])
  keys.delete('search')
  keys.delete('page')

  return [...keys].every(
    (key) =>
      previous[key as keyof ListTransactionsParams] ===
      next[key as keyof ListTransactionsParams]
  )
}

type PendingTransactionType = Extract<TransactionType, 'INCOME' | 'EXPENSE'>

export const usePendingTransactionRange = (type: PendingTransactionType) => {
  const oldestQuery = useTransactions({
    page: 1,
    limit: 1,
    sort: 'date:asc',
    type,
    status: 'PENDING',
  })
  const furthestQuery = useTransactions({
    page: 1,
    limit: 1,
    sort: 'date:desc',
    type,
    status: 'PENDING',
  })

  return {
    response: oldestQuery.data,
    oldestTransaction: oldestQuery.data?.data[0],
    furthestTransaction: furthestQuery.data?.data[0],
    isLoading: oldestQuery.isLoading || furthestQuery.isLoading,
    isError: oldestQuery.isError || furthestQuery.isError,
    error: oldestQuery.error ?? furthestQuery.error,
    refetch: () =>
      Promise.all([oldestQuery.refetch(), furthestQuery.refetch()]),
  }
}

export const getTransactionById = async (
  transactionId: string
): Promise<Transaction> => {
  const { data } = await api.get<Transaction>(
    `${TRANSACTION_API_ENDPOINTS.transactions}/${transactionId}`
  )

  return data
}

export const useTransaction = (transactionId: string | null) =>
  useQuery({
    queryKey: transactionId
      ? TRANSACTION_QUERY_KEYS.detail(transactionId)
      : TRANSACTION_QUERY_KEYS.detail('idle'),
    enabled: transactionId !== null,
    queryFn: () => {
      if (!transactionId) {
        return Promise.reject(new Error('Transaction ID is required'))
      }
      return getTransactionById(transactionId)
    },
  })

const compactParams = (params: ListTransactionsParams) => {
  const compacted: Partial<ListTransactionsParams> = { ...params }

  if (!compacted.type) delete compacted.type
  if (!compacted.status) delete compacted.status
  if (!compacted.accountId) delete compacted.accountId
  if (!compacted.categoryId) delete compacted.categoryId
  if (!compacted.categoryId || compacted.includeSubcategories === undefined) {
    delete compacted.includeSubcategories
  }
  if (!compacted.dateFrom) delete compacted.dateFrom
  if (!compacted.dateTo) delete compacted.dateTo
  if (!compacted.search?.trim()) delete compacted.search

  return compacted
}
