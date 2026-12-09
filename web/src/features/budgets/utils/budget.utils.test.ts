import { describe, expect, it } from 'vitest'
import type { Category, CategoryTreeItem } from '@/features/categories'
import type {
  BudgetCategoryProjection,
  BudgetOverviewItem,
} from '../types/budget.types'
import {
  buildBudgetTransactionsUrl,
  computeBudgetHierarchyGuidance,
  countBudgetsByStatus,
  filterBudgetItemsByStatus,
  flattenBudgetItems,
  formatBudgetCategoryLabel,
  formatBudgetPercentage,
  formatBudgetYearMonthLabel,
  getBudgetedCategoryIds,
  isBudgetAcceleratingWarning,
  isValidYearMonthString,
  parseYearMonthString,
  resolveBudgetCategoryVisual,
  shiftYearMonthString,
  sortBudgetItems,
  yearMonthToString,
} from './budget.utils'

const createCategoryProjection = (
  overrides: Partial<BudgetCategoryProjection> = {}
): BudgetCategoryProjection => ({
  id: 'cat-1',
  displayName: 'Alimentação',
  colorToken: 'orange',
  iconKey: 'utensils',
  isArchived: false,
  parent: null,
  ...overrides,
})

const createBudgetItem = (
  overrides: Partial<BudgetOverviewItem> = {}
): BudgetOverviewItem => ({
  object: 'budget.item',
  id: 'budget-1',
  categoryId: overrides.category?.id ?? 'cat-1',
  yearMonth: '2026-12',
  limitCents: 100_000,
  spentEffectiveCents: 40_000,
  committedPendingCents: 10_000,
  consumedTotalCents: 50_000,
  remainingCents: 50_000,
  exceededCents: 0,
  consumedRatio: 0.5,
  status: 'ON_TRACK',
  dailyAllowanceCents: 2_500,
  transactionCount: 5,
  averageTicketCents: 10_000,
  subcategoriesAllocatedCents: null,
  subcategoriesUnallocatedCents: null,
  category: createCategoryProjection(
    overrides.categoryId ? { id: overrides.categoryId } : undefined
  ),
  subcategories: [],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
})

const createCategory = (overrides: Partial<Category> = {}): Category => ({
  object: 'category.item',
  id: 'cat-1',
  parentId: null,
  name: 'alimentacao',
  displayName: 'Alimentação',
  description: null,
  type: 'EXPENSE',
  colorToken: 'orange',
  iconKey: 'utensils',
  isSystem: false,
  includeInReports: true,
  isArchived: false,
  archivedAt: null,
  sortOrder: 1,
  isEditable: true,
  isVisibleInManagement: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const createCategoryTreeItem = (
  overrides: Partial<CategoryTreeItem> = {}
): CategoryTreeItem => ({
  ...createCategory({ object: 'category.tree_item', ...overrides }),
  parentId: null,
  children: overrides.children ?? [],
})

describe('budget.utils', () => {
  describe('yearMonth helpers', () => {
    it('valida strings YYYY-MM estritamente', () => {
      expect(isValidYearMonthString('2026-01')).toBe(true)
      expect(isValidYearMonthString('2026-12')).toBe(true)

      expect(isValidYearMonthString('2026-00')).toBe(false)
      expect(isValidYearMonthString('2026-13')).toBe(false)
      expect(isValidYearMonthString('2026-1')).toBe(false)
      expect(isValidYearMonthString('0999-12')).toBe(false)
      expect(isValidYearMonthString('2026-12-01')).toBe(false)
      expect(isValidYearMonthString('')).toBe(false)
      expect(isValidYearMonthString(null)).toBe(false)
      expect(isValidYearMonthString(undefined)).toBe(false)
    })

    it('converte entre YearMonth e string YYYY-MM', () => {
      expect(yearMonthToString({ year: 2026, month: 3 })).toBe('2026-03')
      expect(yearMonthToString({ year: 2026, month: 12 })).toBe('2026-12')

      expect(parseYearMonthString('2026-03')).toEqual({ year: 2026, month: 3 })
      expect(parseYearMonthString('invalid')).toBeNull()
    })

    it('desloca meses atravessando virada de ano', () => {
      expect(shiftYearMonthString('2026-01', -1)).toBe('2025-12')
      expect(shiftYearMonthString('2026-12', 1)).toBe('2027-01')
      expect(shiftYearMonthString('2026-06', 2)).toBe('2026-08')
      expect(shiftYearMonthString('invalid', 1)).toBe('invalid')
    })

    it('formata rótulo de mês/ano em português', () => {
      expect(formatBudgetYearMonthLabel('2026-12')).toBe('Dezembro 2026')
      expect(formatBudgetYearMonthLabel('2026-03')).toBe('Março 2026')
      expect(formatBudgetYearMonthLabel('invalid')).toBe('invalid')
    })
  })

  describe('formatBudgetPercentage', () => {
    it('formata percentuais inteiros, frações abaixo de 1% e valores acima de 100%', () => {
      expect(formatBudgetPercentage(0)).toBe('0%')
      expect(formatBudgetPercentage(-0.2)).toBe('0%')
      expect(formatBudgetPercentage(Number.NaN)).toBe('0%')
      expect(formatBudgetPercentage(0.004)).toBe('0,4%')
      expect(formatBudgetPercentage(0.0001)).toBe('0,1%')
      expect(formatBudgetPercentage(0.0096)).toBe('1%')
      expect(formatBudgetPercentage(0.4)).toBe('40%')
      expect(formatBudgetPercentage(1)).toBe('100%')
      expect(formatBudgetPercentage(1.235)).toBe('124%')
    })
  })

  describe('flattenBudgetItems, getBudgetedCategoryIds e countBudgetsByStatus', () => {
    const childExceeded = createBudgetItem({
      id: 'b-child-1',
      categoryId: 'cat-child-1',
      status: 'EXCEEDED',
      consumedRatio: 1.2,
      category: createCategoryProjection({
        id: 'cat-child-1',
        displayName: 'Energéticos',
        parent: {
          id: 'cat-root-1',
          displayName: 'Alimentação',
          colorToken: 'orange',
          iconKey: 'utensils',
          isArchived: false,
        },
      }),
    })

    const rootOnTrack = createBudgetItem({
      id: 'b-root-1',
      categoryId: 'cat-root-1',
      status: 'ON_TRACK',
      consumedRatio: 0.5,
      subcategories: [childExceeded],
    })

    const rootWarning = createBudgetItem({
      id: 'b-root-2',
      categoryId: 'cat-root-2',
      status: 'WARNING',
      consumedRatio: 0.85,
    })

    const rootLimitReached = createBudgetItem({
      id: 'b-root-3',
      categoryId: 'cat-root-3',
      status: 'LIMIT_REACHED',
      consumedRatio: 1,
    })

    const items = [rootOnTrack, rootWarning, rootLimitReached]

    it('achata pais e subcategorias preservando todos os itens', () => {
      const flattened = flattenBudgetItems(items)
      expect(flattened.map((item) => item.id)).toEqual([
        'b-root-1',
        'b-child-1',
        'b-root-2',
        'b-root-3',
      ])
    })

    it('extrai conjunto de categoryIds já orçados', () => {
      const ids = getBudgetedCategoryIds(items)
      expect(ids.has('cat-root-1')).toBe(true)
      expect(ids.has('cat-child-1')).toBe(true)
      expect(ids.has('cat-root-2')).toBe(true)
      expect(ids.has('cat-missing')).toBe(false)
    })

    it('conta orçamentos por status incluindo subcategorias', () => {
      expect(countBudgetsByStatus(items)).toEqual({
        ALL: 4,
        EXCEEDED: 1,
        WARNING: 1,
        ON_TRACK: 1,
        LIMIT_REACHED: 1,
      })
    })
  })

  describe('sortBudgetItems', () => {
    it('ordena por pacing (EXCEEDED -> WARNING -> ON_TRACK -> LIMIT_REACHED), eleva pai com filha urgente e ordena subcategorias', () => {
      const childOnTrack = createBudgetItem({
        id: 'child-on-track',
        categoryId: 'c-sub-1',
        status: 'ON_TRACK',
        consumedRatio: 0.3,
      })
      const childExceeded = createBudgetItem({
        id: 'child-exceeded',
        categoryId: 'c-sub-2',
        status: 'EXCEEDED',
        consumedRatio: 1.25,
      })

      const rootLimitReached = createBudgetItem({
        id: 'root-limit',
        categoryId: 'c-1',
        status: 'LIMIT_REACHED',
        consumedRatio: 1,
      })
      const rootOnTrackLow = createBudgetItem({
        id: 'root-on-track-low',
        categoryId: 'c-2',
        status: 'ON_TRACK',
        consumedRatio: 0.4,
      })
      const rootOnTrackWithExceededChild = createBudgetItem({
        id: 'root-with-exceeded-child',
        categoryId: 'c-3',
        status: 'ON_TRACK',
        consumedRatio: 0.5,
        subcategories: [childOnTrack, childExceeded],
      })
      const rootWarning = createBudgetItem({
        id: 'root-warning',
        categoryId: 'c-4',
        status: 'WARNING',
        consumedRatio: 0.85,
      })
      const rootExceeded = createBudgetItem({
        id: 'root-exceeded',
        categoryId: 'c-5',
        status: 'EXCEEDED',
        consumedRatio: 1.1,
      })

      const input = [
        rootLimitReached,
        rootOnTrackLow,
        rootOnTrackWithExceededChild,
        rootWarning,
        rootExceeded,
      ]

      const sorted = sortBudgetItems(input, 'pacing')

      expect(sorted.map((item) => item.id)).toEqual([
        'root-exceeded',
        'root-with-exceeded-child',
        'root-warning',
        'root-on-track-low',
        'root-limit',
      ])

      expect(sorted[1]?.subcategories.map((sub) => sub.id)).toEqual([
        'child-exceeded',
        'child-on-track',
      ])

      // Não muta o array original
      expect(input.map((item) => item.id)).toEqual([
        'root-limit',
        'root-on-track-low',
        'root-with-exceeded-child',
        'root-warning',
        'root-exceeded',
      ])
    })

    it('desempata por maior consumedRatio dentro do mesmo status de pacing', () => {
      const warnLow = createBudgetItem({
        id: 'warn-low',
        status: 'WARNING',
        consumedRatio: 0.72,
      })
      const warnHigh = createBudgetItem({
        id: 'warn-high',
        status: 'WARNING',
        consumedRatio: 0.92,
      })

      const sorted = sortBudgetItems([warnLow, warnHigh], 'pacing')
      expect(sorted.map((item) => item.id)).toEqual(['warn-high', 'warn-low'])
    })

    it('preserva ordem original do backend quando sortBy = category', () => {
      const a = createBudgetItem({ id: 'a', status: 'ON_TRACK', consumedRatio: 0.1 })
      const b = createBudgetItem({ id: 'b', status: 'EXCEEDED', consumedRatio: 1.5 })
      const c = createBudgetItem({ id: 'c', status: 'WARNING', consumedRatio: 0.9 })

      const sorted = sortBudgetItems([a, b, c], 'category')
      expect(sorted.map((item) => item.id)).toEqual(['a', 'b', 'c'])
    })

    it('ordena por maior consumo (consumedRatio desc, desempate por consumedTotalCents desc)', () => {
      const smallTotal = createBudgetItem({
        id: 'small-total',
        consumedRatio: 0.8,
        consumedTotalCents: 40_000,
      })
      const largeTotal = createBudgetItem({
        id: 'large-total',
        consumedRatio: 0.8,
        consumedTotalCents: 120_000,
      })
      const highestRatio = createBudgetItem({
        id: 'highest-ratio',
        consumedRatio: 1.3,
        consumedTotalCents: 26_000,
      })

      const sorted = sortBudgetItems(
        [smallTotal, largeTotal, highestRatio],
        'consumed'
      )

      expect(sorted.map((item) => item.id)).toEqual([
        'highest-ratio',
        'large-total',
        'small-total',
      ])
    })
  })

  describe('filterBudgetItemsByStatus', () => {
    const childExceeded = createBudgetItem({
      id: 'sub-exceeded',
      status: 'EXCEEDED',
    })
    const childOnTrack = createBudgetItem({
      id: 'sub-on-track',
      status: 'ON_TRACK',
    })
    const parentOnTrackWithMixedChildren = createBudgetItem({
      id: 'parent-mixed',
      status: 'ON_TRACK',
      subcategories: [childExceeded, childOnTrack],
    })
    const parentWarningWithChildren = createBudgetItem({
      id: 'parent-warning',
      status: 'WARNING',
      subcategories: [childOnTrack],
    })
    const parentLimitReached = createBudgetItem({
      id: 'parent-limit',
      status: 'LIMIT_REACHED',
    })

    const items = [
      parentOnTrackWithMixedChildren,
      parentWarningWithChildren,
      parentLimitReached,
    ]

    it('retorna todos os itens quando filtro é ALL', () => {
      expect(filterBudgetItemsByStatus(items, 'ALL')).toHaveLength(3)
    })

    it('mantém pai com apenas subcategorias correspondentes quando só a filha casa com o filtro', () => {
      const exceeded = filterBudgetItemsByStatus(items, 'EXCEEDED')
      expect(exceeded).toHaveLength(1)
      expect(exceeded[0]?.id).toBe('parent-mixed')
      expect(exceeded[0]?.subcategories.map((sub) => sub.id)).toEqual([
        'sub-exceeded',
      ])
    })

    it('mantém todas as subcategorias quando o próprio pai casa com o filtro', () => {
      const warning = filterBudgetItemsByStatus(items, 'WARNING')
      expect(warning).toHaveLength(1)
      expect(warning[0]?.id).toBe('parent-warning')
      expect(warning[0]?.subcategories.map((sub) => sub.id)).toEqual([
        'sub-on-track',
      ])
    })
  })

  describe('resolveBudgetCategoryVisual e formatBudgetCategoryLabel', () => {
    it('herda cor e ícone da categoria pai quando a subcategoria não define próprios', () => {
      const child = createCategoryProjection({
        id: 'cat-child',
        displayName: 'Delivery',
        colorToken: null,
        iconKey: null,
        parent: {
          id: 'cat-parent',
          displayName: 'Alimentação',
          colorToken: 'emerald',
          iconKey: 'utensils',
          isArchived: false,
        },
      })

      const visual = resolveBudgetCategoryVisual(child)
      expect(visual.colorOption.key).toBe('emerald')
      expect(visual.iconOption.key).toBe('utensils')
    })

    it('prioriza cor e ícone próprios sobre o pai e usa fallback EXPENSE quando ambos são nulos', () => {
      const ownVisual = resolveBudgetCategoryVisual(
        createCategoryProjection({
          colorToken: 'blue',
          iconKey: 'car',
          parent: {
            id: 'cat-parent',
            displayName: 'Transporte',
            colorToken: 'emerald',
            iconKey: 'utensils',
            isArchived: false,
          },
        })
      )
      expect(ownVisual.colorOption.key).toBe('blue')
      expect(ownVisual.iconOption.key).toBe('car')

      const fallbackVisual = resolveBudgetCategoryVisual(
        createCategoryProjection({
          colorToken: null,
          iconKey: null,
          parent: null,
        })
      )
      expect(fallbackVisual.colorOption).toBeDefined()
      expect(fallbackVisual.iconOption).toBeDefined()
    })

    it('exibe breadcrumb Pai › Filha apenas quando a subcategoria não está aninhada sob o pai', () => {
      const child = createCategoryProjection({
        displayName: 'Supermercado',
        parent: {
          id: 'cat-parent',
          displayName: 'Alimentação',
          colorToken: 'orange',
          iconKey: 'utensils',
          isArchived: false,
        },
      })

      expect(formatBudgetCategoryLabel(child, false)).toBe(
        'Alimentação › Supermercado'
      )
      expect(formatBudgetCategoryLabel(child, true)).toBe('Supermercado')
    })
  })

  describe('buildBudgetTransactionsUrl', () => {
    it('gera deep-link de /transactions com view=EXPENSE, categoryId e intervalo completo do mês', () => {
      const decItem = createBudgetItem({
        categoryId: 'cat-food',
        yearMonth: '2026-12',
      })
      expect(buildBudgetTransactionsUrl(decItem)).toBe(
        '/transactions?view=EXPENSE&categoryId=cat-food&dateFrom=2026-12-01&dateTo=2026-12-31'
      )

      const leapFebItem = createBudgetItem({
        categoryId: 'cat-food',
        yearMonth: '2024-02',
      })
      expect(buildBudgetTransactionsUrl(leapFebItem)).toBe(
        '/transactions?view=EXPENSE&categoryId=cat-food&dateFrom=2024-02-01&dateTo=2024-02-29'
      )
    })
  })

  describe('computeBudgetHierarchyGuidance', () => {
    const subMarket = createCategory({
      id: 'cat-market',
      parentId: 'cat-food',
      displayName: 'Supermercado',
      name: 'supermercado',
    })
    const subDelivery = createCategory({
      id: 'cat-delivery',
      parentId: 'cat-food',
      displayName: 'Delivery',
      name: 'delivery',
    })
    const subBakery = createCategory({
      id: 'cat-bakery',
      parentId: 'cat-food',
      displayName: 'Padaria',
      name: 'padaria',
    })
    const rootFood = createCategoryTreeItem({
      id: 'cat-food',
      displayName: 'Alimentação',
      children: [subMarket, subDelivery, subBakery],
    })
    const rootTransport = createCategoryTreeItem({
      id: 'cat-transport',
      displayName: 'Transporte',
      children: [
        createCategory({
          id: 'cat-uber',
          parentId: 'cat-transport',
          displayName: 'Uber',
          name: 'uber',
        }),
      ],
    })

    const categories: CategoryTreeItem[] = [rootFood, rootTransport]

    const foodParentProjection = {
      id: 'cat-food',
      displayName: 'Alimentação',
      colorToken: 'orange',
      iconKey: 'utensils',
      isArchived: false,
    }

    const marketBudget = createBudgetItem({
      id: 'b-market',
      categoryId: 'cat-market',
      limitCents: 60_000,
      category: createCategoryProjection({
        id: 'cat-market',
        displayName: 'Supermercado',
        parent: foodParentProjection,
      }),
    })
    const deliveryBudget = createBudgetItem({
      id: 'b-delivery',
      categoryId: 'cat-delivery',
      limitCents: 25_000,
      category: createCategoryProjection({
        id: 'cat-delivery',
        displayName: 'Delivery',
        parent: foodParentProjection,
      }),
    })
    const foodBudget = createBudgetItem({
      id: 'b-food',
      categoryId: 'cat-food',
      limitCents: 100_000,
      category: createCategoryProjection({
        id: 'cat-food',
        displayName: 'Alimentação',
        parent: null,
      }),
      subcategories: [marketBudget, deliveryBudget],
    })

    it('calcula teto disponível do pai ao criar nova subcategoria', () => {
      const guidance = computeBudgetHierarchyGuidance({
        categoryId: 'cat-bakery',
        categories,
        overviewItems: [foodBudget],
      })

      expect(guidance.parentBudget).toEqual({
        id: 'b-food',
        displayName: 'Alimentação',
        limitCents: 100_000,
        availableCents: 15_000,
      })
      expect(guidance.childrenSumCents).toBe(0)
      expect(guidance.existingBudgetIdsByCategoryId.has('cat-food')).toBe(true)
      expect(guidance.existingBudgetIdsByCategoryId.has('cat-market')).toBe(true)
    })

    it('exclui o limite atual da subcategoria editada ao calcular teto disponível do pai', () => {
      const guidance = computeBudgetHierarchyGuidance({
        categoryId: 'cat-delivery',
        categories,
        overviewItems: [foodBudget],
        editingBudgetId: 'b-delivery',
      })

      expect(guidance.parentBudget).toEqual({
        id: 'b-food',
        displayName: 'Alimentação',
        limitCents: 100_000,
        availableCents: 40_000,
      })
    })

    it('não retorna parentBudget quando a categoria pai ainda não possui orçamento no mês', () => {
      const guidance = computeBudgetHierarchyGuidance({
        categoryId: 'cat-uber',
        categories,
        overviewItems: [foodBudget],
      })

      expect(guidance.parentBudget).toBeUndefined()
      expect(guidance.childrenSumCents).toBe(0)
    })

    it('soma subcategorias já orçadas (aninhadas) ao editar categoria pai', () => {
      const guidance = computeBudgetHierarchyGuidance({
        categoryId: 'cat-food',
        categories,
        overviewItems: [foodBudget],
        editingBudgetId: 'b-food',
      })

      expect(guidance.parentBudget).toBeUndefined()
      expect(guidance.childrenSumCents).toBe(85_000)
    })

    it('soma subcategorias avulsas já orçadas ao criar orçamento para categoria pai', () => {
      const guidance = computeBudgetHierarchyGuidance({
        categoryId: 'cat-food',
        categories,
        overviewItems: [marketBudget, deliveryBudget],
      })

      expect(guidance.parentBudget).toBeUndefined()
      expect(guidance.childrenSumCents).toBe(85_000)
    })

    it('retorna guidance vazio quando categoryId não está selecionado', () => {
      const guidance = computeBudgetHierarchyGuidance({
        categoryId: null,
        categories,
        overviewItems: [foodBudget],
      })

      expect(guidance.parentBudget).toBeUndefined()
      expect(guidance.childrenSumCents).toBe(0)
      expect(guidance.existingBudgetIdsByCategoryId.size).toBe(3)
    })
  })

  describe('isBudgetAcceleratingWarning', () => {
    it('identifica ritmo acelerado apenas quando WARNING com consumedRatio < 0.8 em mês CURRENT', () => {
      const accelerating = createBudgetItem({
        status: 'WARNING',
        consumedRatio: 0.65,
      })
      const nearLimit = createBudgetItem({
        status: 'WARNING',
        consumedRatio: 0.85,
      })
      const onTrack = createBudgetItem({
        status: 'ON_TRACK',
        consumedRatio: 0.5,
      })

      expect(isBudgetAcceleratingWarning(accelerating, 'CURRENT')).toBe(true)
      expect(isBudgetAcceleratingWarning(accelerating, 'PAST')).toBe(false)
      expect(isBudgetAcceleratingWarning(accelerating, 'FUTURE')).toBe(false)
      expect(isBudgetAcceleratingWarning(nearLimit, 'CURRENT')).toBe(false)
      expect(isBudgetAcceleratingWarning(onTrack, 'CURRENT')).toBe(false)
    })
  })
})
