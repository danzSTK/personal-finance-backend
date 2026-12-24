import {
  buildCategoryLookup,
  getCategoryColorOption,
  getCategoryIconOption,
  type Category,
  type CategoryTreeItem,
} from '@/features/categories'
import {
  formatMonthYearLabel,
  getMonthEndDateOnly,
  getMonthStartDateOnly,
  shiftYearMonth,
  type YearMonth,
} from '@/shared/utils/dateOnly'
import {
  BUDGET_PACING_PRIORITY,
  BUDGET_YEAR_MONTH_REGEX,
} from '../constants/budget.constants'
import type {
  BudgetCategoryProjection,
  BudgetOverviewItem,
  BudgetPeriodType,
} from '../types/budget.types'
import type {
  BudgetSortOption,
  BudgetStatusFilter,
} from '../types/budget-ui.types'

export interface BudgetParentGuidance {
  id: string
  displayName: string
  limitCents: number
  availableCents: number
}

export interface ComputeBudgetHierarchyGuidanceParams {
  categoryId: string | null | undefined
  categories: ReadonlyArray<Category | CategoryTreeItem>
  overviewItems: readonly BudgetOverviewItem[]
  editingBudgetId?: string | null
}

export interface BudgetHierarchyGuidance {
  parentBudget?: BudgetParentGuidance
  childrenSumCents: number
  existingBudgetIdsByCategoryId: ReadonlySet<string>
}

export const isValidYearMonthString = (
  value: string | null | undefined
): value is string =>
  typeof value === 'string' && BUDGET_YEAR_MONTH_REGEX.test(value)

export const yearMonthToString = (ym: YearMonth): string =>
  `${String(ym.year).padStart(4, '0')}-${String(ym.month).padStart(2, '0')}`

export const parseYearMonthString = (
  value: string | null | undefined
): YearMonth | null => {
  if (!isValidYearMonthString(value)) {
    return null
  }

  const [yearPart, monthPart] = value.split('-')
  return {
    year: Number(yearPart),
    month: Number(monthPart),
  }
}

export const shiftYearMonthString = (
  yearMonth: string,
  deltaMonths: number
): string => {
  const parsed = parseYearMonthString(yearMonth)
  if (!parsed) {
    return yearMonth
  }

  return yearMonthToString(shiftYearMonth(parsed, deltaMonths))
}

export const formatBudgetYearMonthLabel = (yearMonth: string): string => {
  const parsed = parseYearMonthString(yearMonth)
  if (!parsed) {
    return yearMonth
  }

  return formatMonthYearLabel(parsed)
}

export const formatBudgetPercentage = (ratio: number): string => {
  if (!Number.isFinite(ratio) || ratio <= 0) {
    return '0%'
  }

  const percentage = ratio * 100
  if (percentage < 1) {
    const roundedTenth = Math.round(percentage * 10) / 10
    if (roundedTenth >= 1) {
      return '1%'
    }

    const formatted = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(Math.max(roundedTenth, 0.1))

    return `${formatted}%`
  }

  return `${Math.round(percentage)}%`
}

export const flattenBudgetItems = (
  items: readonly BudgetOverviewItem[]
): BudgetOverviewItem[] => {
  const result: BudgetOverviewItem[] = []

  for (const item of items) {
    result.push(item)
    if (item.subcategories.length > 0) {
      result.push(...flattenBudgetItems(item.subcategories))
    }
  }

  return result
}

export const getBudgetedCategoryIds = (
  items: readonly BudgetOverviewItem[]
): ReadonlySet<string> =>
  new Set(flattenBudgetItems(items).map((item) => item.categoryId))

export const countBudgetsByStatus = (
  items: readonly BudgetOverviewItem[]
): Record<BudgetStatusFilter, number> => {
  const counts: Record<BudgetStatusFilter, number> = {
    ALL: 0,
    EXCEEDED: 0,
    LIMIT_REACHED: 0,
    WARNING: 0,
    ON_TRACK: 0,
  }

  for (const item of flattenBudgetItems(items)) {
    counts.ALL += 1
    counts[item.status] += 1
  }

  return counts
}

const getEffectivePacingPriority = (item: BudgetOverviewItem): number => {
  let priority = BUDGET_PACING_PRIORITY[item.status]

  for (const sub of item.subcategories) {
    const subPriority = getEffectivePacingPriority(sub)
    if (subPriority < priority) {
      priority = subPriority
    }
  }

  return priority
}

export const sortBudgetItems = (
  items: readonly BudgetOverviewItem[],
  sortBy: BudgetSortOption
): BudgetOverviewItem[] => {
  if (sortBy === 'category') {
    return items.map((item) => ({
      ...item,
      subcategories: sortBudgetItems(item.subcategories, sortBy),
    }))
  }

  const indexed = items.map((item, index) => ({
    item: {
      ...item,
      subcategories: sortBudgetItems(item.subcategories, sortBy),
    },
    index,
  }))

  indexed.sort((a, b) => {
    if (sortBy === 'consumed') {
      const ratioDiff = b.item.consumedRatio - a.item.consumedRatio
      if (ratioDiff !== 0) {
        return ratioDiff
      }

      const consumedDiff = b.item.consumedTotalCents - a.item.consumedTotalCents
      if (consumedDiff !== 0) {
        return consumedDiff
      }

      return a.index - b.index
    }

    const effectivePriorityDiff =
      getEffectivePacingPriority(a.item) - getEffectivePacingPriority(b.item)
    if (effectivePriorityDiff !== 0) {
      return effectivePriorityDiff
    }

    const ownPriorityDiff =
      BUDGET_PACING_PRIORITY[a.item.status] -
      BUDGET_PACING_PRIORITY[b.item.status]
    if (ownPriorityDiff !== 0) {
      return ownPriorityDiff
    }

    const ratioDiff = b.item.consumedRatio - a.item.consumedRatio
    if (ratioDiff !== 0) {
      return ratioDiff
    }

    return a.index - b.index
  })

  return indexed.map(({ item }) => item)
}

export const filterBudgetItemsByStatus = (
  items: readonly BudgetOverviewItem[],
  statusFilter: BudgetStatusFilter
): BudgetOverviewItem[] => {
  if (statusFilter === 'ALL') {
    return items.map((item) => ({
      ...item,
      subcategories: [...item.subcategories],
    }))
  }

  const filtered: BudgetOverviewItem[] = []

  for (const item of items) {
    if (item.status === statusFilter) {
      filtered.push({
        ...item,
        subcategories: [...item.subcategories],
      })
      continue
    }

    const matchingSubcategories = item.subcategories.filter(
      (sub) => sub.status === statusFilter
    )
    if (matchingSubcategories.length > 0) {
      filtered.push({
        ...item,
        subcategories: matchingSubcategories,
      })
    }
  }

  return filtered
}

export const resolveBudgetCategoryVisual = (
  category: BudgetCategoryProjection
) => {
  const colorToken = category.colorToken ?? category.parent?.colorToken ?? null
  const iconKey = category.iconKey ?? category.parent?.iconKey ?? null

  return {
    colorOption: getCategoryColorOption(colorToken, 'EXPENSE'),
    iconOption: getCategoryIconOption(iconKey),
  }
}

export const formatBudgetCategoryLabel = (
  category: BudgetCategoryProjection,
  isNestedUnderParent: boolean
): string => {
  if (!isNestedUnderParent && category.parent) {
    return `${category.parent.displayName} › ${category.displayName}`
  }

  return category.displayName
}

export const buildBudgetTransactionsUrl = (
  item: BudgetOverviewItem
): string => {
  const params = new URLSearchParams({
    view: 'EXPENSE',
    categoryId: item.categoryId,
  })

  const parsedYearMonth = parseYearMonthString(item.yearMonth)
  if (parsedYearMonth) {
    params.set('dateFrom', getMonthStartDateOnly(parsedYearMonth))
    params.set('dateTo', getMonthEndDateOnly(parsedYearMonth))
  }

  return `/transactions?${params.toString()}`
}

export const computeBudgetHierarchyGuidance = ({
  categoryId,
  categories,
  overviewItems,
  editingBudgetId,
}: ComputeBudgetHierarchyGuidanceParams): BudgetHierarchyGuidance => {
  const flattenedOverview = flattenBudgetItems(overviewItems)
  const existingBudgetIdsByCategoryId = new Set(
    flattenedOverview.map((item) => item.categoryId)
  )

  if (!categoryId) {
    return {
      childrenSumCents: 0,
      existingBudgetIdsByCategoryId,
    }
  }

  const lookup = buildCategoryLookup(categories)
  const selectedCategory = lookup.byId.get(categoryId)
  const currentBudgetItem = flattenedOverview.find(
    (item) => item.categoryId === categoryId
  )

  const parentCategoryId =
    selectedCategory?.parentId ?? currentBudgetItem?.category.parent?.id ?? null

  if (parentCategoryId !== null) {
    const parentOverviewItem = flattenedOverview.find(
      (item) => item.categoryId === parentCategoryId
    )

    if (!parentOverviewItem) {
      return {
        childrenSumCents: 0,
        existingBudgetIdsByCategoryId,
      }
    }

    const otherChildrenSumCents = parentOverviewItem.subcategories.reduce(
      (sum, child) =>
        editingBudgetId && child.id === editingBudgetId
          ? sum
          : sum + child.limitCents,
      0
    )

    return {
      parentBudget: {
        id: parentOverviewItem.id,
        displayName: parentOverviewItem.category.displayName,
        limitCents: parentOverviewItem.limitCents,
        availableCents: Math.max(
          0,
          parentOverviewItem.limitCents - otherChildrenSumCents
        ),
      },
      childrenSumCents: 0,
      existingBudgetIdsByCategoryId,
    }
  }

  const childrenSumCents = flattenedOverview.reduce((sum, item) => {
    if (editingBudgetId && item.id === editingBudgetId) {
      return sum
    }

    const itemParentId =
      item.category.parent?.id ?? lookup.byId.get(item.categoryId)?.parentId

    return itemParentId === categoryId ? sum + item.limitCents : sum
  }, 0)

  return {
    childrenSumCents,
    existingBudgetIdsByCategoryId,
  }
}

export const isBudgetAcceleratingWarning = (
  item: BudgetOverviewItem,
  periodType: BudgetPeriodType
): boolean =>
  item.status === 'WARNING' &&
  item.consumedRatio < 0.8 &&
  periodType === 'CURRENT'
