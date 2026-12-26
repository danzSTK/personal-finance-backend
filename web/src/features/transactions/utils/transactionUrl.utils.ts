import {
  TRANSACTION_CREATE_INTENT_QUERY_PARAM,
  TRANSACTION_DEFAULT_LIMIT,
  TRANSACTION_DEFAULT_PAGE,
  TRANSACTION_OPEN_ID_QUERY_PARAM,
  TRANSACTION_PAGE_SIZE_OPTIONS,
  TRANSACTION_SEARCH_MAX_LENGTH,
} from '../constants/transaction.constants'
import type { TransactionView } from '../types/transaction-ui.types'
import type { TransactionStatus } from '../types/transaction.types'
import { API_MAX_PAGE } from '@/shared/config/pagination'
import {
  getCurrentYearMonth,
  getMonthEndDateOnly,
  getMonthStartDateOnly,
  isValidDateOnly,
  type YearMonth,
} from '@/shared/utils/dateOnly'

export type TransactionCreateIntent =
  | Extract<TransactionView, 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'ADJUSTMENT'>
  | 'FISCAL_NOTE'

export interface TransactionUrlState {
  view: TransactionView
  period: YearMonth
  page: number
  limit: number
  search: string
  filters: {
    accountId: string | null
    categoryId: string | null
    includeSubcategories: boolean
    status: TransactionStatus | null
    dateFrom: string
    dateTo: string
  }
}

export type TransactionUrlPatch = Partial<{
  view: TransactionView
  period: YearMonth
  page: number
  limit: number
  search: string
  accountId: string | null
  categoryId: string | null
  includeSubcategories: boolean
  status: TransactionStatus | null
  dateFrom: string
  dateTo: string
}>

const TRANSACTION_VIEW_VALUES: TransactionView[] = [
  'ALL',
  'EXPENSE',
  'INCOME',
  'TRANSFER',
  'ADJUSTMENT',
]

const TRANSACTION_STATUS_VALUES: TransactionStatus[] = ['PENDING', 'EFFECTIVE']

const SAFE_TRANSACTION_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/

export const parseTransactionOpenId = (
  searchParams: URLSearchParams
): string | null => {
  const trimmed = searchParams.get(TRANSACTION_OPEN_ID_QUERY_PARAM)?.trim()
  if (!trimmed || !SAFE_TRANSACTION_ID_PATTERN.test(trimmed)) {
    return null
  }

  return trimmed
}

export const clearTransactionOpenParam = (
  searchParams: URLSearchParams
): URLSearchParams => {
  const nextSearchParams = new URLSearchParams(searchParams)
  nextSearchParams.delete(TRANSACTION_OPEN_ID_QUERY_PARAM)
  return nextSearchParams
}

export const parseYearMonthFromDateOnly = (
  value: string | null | undefined
): YearMonth | null => {
  if (!value || !isValidDateOnly(value)) {
    return null
  }

  return parsePeriod(value.slice(0, 7))
}

export const parseTransactionCreateIntent = (
  searchParams: URLSearchParams
): TransactionCreateIntent | null => {
  const value = searchParams.get(TRANSACTION_CREATE_INTENT_QUERY_PARAM)

  return value === 'INCOME' ||
    value === 'EXPENSE' ||
    value === 'TRANSFER' ||
    value === 'ADJUSTMENT' ||
    value === 'FISCAL_NOTE'
    ? value
    : null
}

export const clearTransactionCreateParam = (
  searchParams: URLSearchParams
): URLSearchParams => {
  const nextSearchParams = new URLSearchParams(searchParams)
  nextSearchParams.delete(TRANSACTION_CREATE_INTENT_QUERY_PARAM)
  return nextSearchParams
}

export const parseTransactionUrlState = (
  searchParams: URLSearchParams
): TransactionUrlState => {
  const period = parsePeriod(searchParams.get('period')) ?? getCurrentYearMonth()
  const defaultDateFrom = getMonthStartDateOnly(period)
  const defaultDateTo = getMonthEndDateOnly(period)
  const view = parseView(searchParams.get('view'))
  const dateFrom = parseDateOnlyParam(searchParams.get('dateFrom')) ?? defaultDateFrom
  const dateTo = parseDateOnlyParam(searchParams.get('dateTo')) ?? defaultDateTo
  const categoryId =
    view === 'TRANSFER' || view === 'ADJUSTMENT'
      ? null
      : parseNullableString(searchParams.get('categoryId'))
  const includeSubcategories =
    categoryId !== null && searchParams.get('includeSubcategories') === 'false'
      ? false
      : true

  return {
    view,
    period,
    page: parsePage(searchParams.get('page')) ?? TRANSACTION_DEFAULT_PAGE,
    limit: parseLimit(searchParams.get('limit')),
    search: normalizeSearch(searchParams.get('q')),
    filters: {
      accountId: parseNullableString(searchParams.get('accountId')),
      categoryId,
      includeSubcategories,
      status: parseStatus(searchParams.get('status')),
      dateFrom,
      dateTo,
    },
  }
}

export const buildTransactionSearchParams = (
  state: TransactionUrlState,
  patch: TransactionUrlPatch = {}
): URLSearchParams => {
  const nextPeriod =
    hasPatchKey(patch, 'period') && patch.period ? patch.period : state.period
  const defaultDateFrom = getMonthStartDateOnly(nextPeriod)
  const defaultDateTo = getMonthEndDateOnly(nextPeriod)
  const nextView =
    hasPatchKey(patch, 'view') && patch.view ? patch.view : state.view
  const nextDateFrom =
    hasPatchKey(patch, 'dateFrom') && patch.dateFrom
      ? patch.dateFrom
      : state.filters.dateFrom
  const nextDateTo =
    hasPatchKey(patch, 'dateTo') && patch.dateTo
      ? patch.dateTo
      : state.filters.dateTo
  const nextAccountId = hasPatchKey(patch, 'accountId')
    ? patch.accountId
    : state.filters.accountId
  const rawNextCategoryId = hasPatchKey(patch, 'categoryId')
    ? patch.categoryId
    : state.filters.categoryId
  const nextCategoryId =
    nextView === 'TRANSFER' || nextView === 'ADJUSTMENT'
      ? null
      : parseNullableString(rawNextCategoryId ?? null)
  const nextIncludeSubcategories =
    nextCategoryId === null
      ? true
      : hasPatchKey(patch, 'includeSubcategories') &&
          typeof patch.includeSubcategories === 'boolean'
        ? patch.includeSubcategories
        : state.filters.includeSubcategories
  const nextStatus = hasPatchKey(patch, 'status')
    ? patch.status
    : state.filters.status
  const nextPage =
    hasPatchKey(patch, 'page') &&
    typeof patch.page === 'number' &&
    patch.page <= API_MAX_PAGE
      ? patch.page
      : state.page
  const nextLimit =
    hasPatchKey(patch, 'limit') && typeof patch.limit === 'number'
      ? patch.limit
      : state.limit
  const nextSearch = hasPatchKey(patch, 'search')
    ? normalizeSearch(patch.search)
    : state.search
  const params = new URLSearchParams()

  setPeriodParam(params, nextPeriod)
  setStringParam(params, 'view', nextView === 'ALL' ? null : nextView)
  setNumberParam(
    params,
    'page',
    nextPage,
    TRANSACTION_DEFAULT_PAGE
  )
  setNumberParam(
    params,
    'limit',
    nextLimit,
    TRANSACTION_DEFAULT_LIMIT
  )
  setStringParam(params, 'q', nextSearch)
  setStringParam(params, 'accountId', nextAccountId)
  setStringParam(params, 'categoryId', nextCategoryId)
  if (nextCategoryId !== null && !nextIncludeSubcategories) {
    params.set('includeSubcategories', 'false')
  }
  setStringParam(params, 'status', nextStatus)
  setStringParam(
    params,
    'dateFrom',
    nextDateFrom === defaultDateFrom ? null : nextDateFrom
  )
  setStringParam(
    params,
    'dateTo',
    nextDateTo === defaultDateTo ? null : nextDateTo
  )

  return params
}

export const buildTransactionsUrl = (
  basePath: string,
  state: TransactionUrlState,
  patch: TransactionUrlPatch = {}
): string => {
  const params = buildTransactionSearchParams(state, patch)
  const query = params.toString()

  return query ? `${basePath}?${query}` : basePath
}

export const normalizeSearch = (value: string | null | undefined): string =>
  value?.trim().slice(0, TRANSACTION_SEARCH_MAX_LENGTH).trimEnd() ?? ''

const parseView = (value: string | null): TransactionView =>
  value && isTransactionView(value) ? value : 'ALL'

const parseStatus = (value: string | null): TransactionStatus | null =>
  value && isTransactionStatus(value) ? value : null

const parseLimit = (value: string | null): number => {
  const parsed = parsePositiveInteger(value)

  return parsed && isPageSizeOption(parsed)
    ? parsed
    : TRANSACTION_DEFAULT_LIMIT
}

const parsePositiveInteger = (value: string | null): number | null => {
  if (!value || !/^\d+$/.test(value)) return null

  const parsed = Number(value)
  return parsed > 0 ? parsed : null
}

const parsePage = (value: string | null): number | null => {
  const parsed = parsePositiveInteger(value)

  return parsed !== null && parsed <= API_MAX_PAGE ? parsed : null
}

const parsePeriod = (value: string | null): YearMonth | null => {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return null

  const [yearValue = '', monthValue = ''] = value.split('-')
  const year = Number(yearValue)
  const month = Number(monthValue)

  if (!Number.isInteger(year) || month < 1 || month > 12) {
    return null
  }

  return { year, month }
}

const parseDateOnlyParam = (value: string | null): string | null =>
  value && isValidDateOnly(value) ? value : null

const parseNullableString = (value: string | null): string | null => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

const isPageSizeOption = (
  value: number
): value is (typeof TRANSACTION_PAGE_SIZE_OPTIONS)[number] =>
  TRANSACTION_PAGE_SIZE_OPTIONS.some((option) => option === value)

const isTransactionView = (value: string): value is TransactionView =>
  TRANSACTION_VIEW_VALUES.some((option) => option === value)

const isTransactionStatus = (value: string): value is TransactionStatus =>
  TRANSACTION_STATUS_VALUES.some((option) => option === value)

const hasPatchKey = (
  patch: TransactionUrlPatch,
  key: keyof TransactionUrlPatch
): boolean => Object.prototype.hasOwnProperty.call(patch, key)

const setPeriodParam = (params: URLSearchParams, period: YearMonth) => {
  const current = getCurrentYearMonth()

  if (period.year === current.year && period.month === current.month) {
    return
  }

  params.set('period', `${period.year}-${String(period.month).padStart(2, '0')}`)
}

const setStringParam = (
  params: URLSearchParams,
  key: string,
  value: string | null | undefined
) => {
  const trimmed = value?.trim()

  if (trimmed) {
    params.set(key, trimmed)
  }
}

const setNumberParam = (
  params: URLSearchParams,
  key: string,
  value: number,
  defaultValue: number
) => {
  if (value !== defaultValue) {
    params.set(key, String(value))
  }
}
