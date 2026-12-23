import { MemoryRouter } from 'react-router-dom'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  BudgetOverviewItem,
  BudgetOverviewResponse,
} from '../../types/budget.types'
import { BudgetsPage } from './BudgetsPage'

const queryState = vi.hoisted(() => ({
  data: undefined as BudgetOverviewResponse | undefined,
  isLoading: false,
  isError: false,
  error: null as unknown,
  refetch: vi.fn(),
  useBudgetsOverviewSpy: vi.fn(),
}))

vi.mock('../../api/queries', () => ({
  useBudgetsOverview: (yearMonth?: string) => {
    queryState.useBudgetsOverviewSpy(yearMonth)
    return {
      data: queryState.data,
      isLoading: queryState.isLoading,
      isError: queryState.isError,
      error: queryState.error,
      refetch: queryState.refetch,
    }
  },
}))

vi.mock('../../api/mutations', () => ({
  useCreateBudget: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
  }),
  useUpdateBudget: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
  }),
  useDeleteBudget: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
  }),
  useCopyBudgets: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
  }),
}))

vi.mock('@/features/categories', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/categories')>()
  return {
    ...actual,
    useCategories: () => ({
      data: {
        data: [],
        meta: {
          total: 0,
          page: 1,
          limit: 100,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
      isLoading: false,
    }),
  }
})

beforeAll(() => {
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = vi.fn()
  }
  if (typeof Element.prototype.hasPointerCapture !== 'function') {
    Element.prototype.hasPointerCapture = vi.fn(() => false)
  }
  if (typeof Element.prototype.setPointerCapture !== 'function') {
    Element.prototype.setPointerCapture = vi.fn()
  }
  if (typeof Element.prototype.releasePointerCapture !== 'function') {
    Element.prototype.releasePointerCapture = vi.fn()
  }
})

const makeItem = (
  overrides: Partial<BudgetOverviewItem> & {
    id: string
    categoryId: string
    displayName: string
  }
): BudgetOverviewItem => {
  const { displayName, ...rest } = overrides
  return {
    object: 'budget.item',
    yearMonth: '2026-12',
    limitCents: 100000,
    spentEffectiveCents: 50000,
    committedPendingCents: 0,
    consumedTotalCents: 50000,
    remainingCents: 50000,
    exceededCents: 0,
    consumedRatio: 0.5,
    status: 'ON_TRACK',
    dailyAllowanceCents: 2500,
    transactionCount: 2,
    averageTicketCents: 25000,
    subcategoriesAllocatedCents: null,
    subcategoriesUnallocatedCents: null,
    category: {
      id: rest.categoryId,
      displayName,
      colorToken: 'blue',
      iconKey: 'tag',
      isArchived: false,
      parent: null,
    },
    subcategories: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...rest,
  }
}

const makeCurrentOverview = (
  items: BudgetOverviewItem[]
): BudgetOverviewResponse => ({
  object: 'budget.overview',
  yearMonth: '2026-12',
  periodType: 'CURRENT',
  calendar: {
    timezone: 'America/Sao_Paulo',
    referenceDate: '2026-12-08',
    daysInMonth: 31,
    dayOfMonth: 8,
    remainingDays: 23,
    timeElapsedRatio: 8 / 31,
  },
  summary: {
    object: 'budget.summary.current',
    operationalBalanceCents: 400000,
    reserveBalanceCents: 1500000,
    totalBudgetedCents: 250000,
    pendingExpensesCents: 50000,
    unspentBudgetsCents: 120000,
    committedTotalCents: 170000,
    safeToSpendCents: 230000,
    pendingIncomeCents: 100000,
    projectedSafeToSpendCents: 330000,
  },
  items,
})

const renderPage = (initialEntry = '/budgets') =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <BudgetsPage />
    </MemoryRouter>
  )

describe('BudgetsPage', () => {
  beforeEach(() => {
    queryState.data = undefined
    queryState.isLoading = false
    queryState.isError = false
    queryState.error = null
    queryState.refetch.mockReset()
    queryState.useBudgetsOverviewSpy.mockReset()
  })

  it('renders CURRENT Safe-to-Spend hero and sorts by pacing urgency by default, switching to category order via selector', async () => {
    const user = userEvent.setup()

    const onTrackItem = makeItem({
      id: 'b-housing',
      categoryId: 'cat-housing',
      displayName: 'Moradia',
      status: 'ON_TRACK',
      consumedRatio: 0.3,
    })
    const exceededItem = makeItem({
      id: 'b-leisure',
      categoryId: 'cat-leisure',
      displayName: 'Lazer',
      status: 'EXCEEDED',
      consumedTotalCents: 120000,
      remainingCents: 0,
      exceededCents: 20000,
      consumedRatio: 1.2,
    })
    const warningItem = makeItem({
      id: 'b-food',
      categoryId: 'cat-food',
      displayName: 'Alimentação',
      status: 'WARNING',
      consumedTotalCents: 85000,
      remainingCents: 15000,
      consumedRatio: 0.85,
    })

    // Backend returns category order: Moradia -> Lazer -> Alimentação
    queryState.data = makeCurrentOverview([
      onTrackItem,
      exceededItem,
      warningItem,
    ])

    renderPage()

    expect(queryState.useBudgetsOverviewSpy).toHaveBeenCalledWith(undefined)
    expect(screen.getByText('Livre para gastar hoje')).toBeInTheDocument()
    expect(screen.getByText(/2\.300,00/)).toBeInTheDocument()

    const getCardHeadings = () =>
      screen
        .getAllByRole('article')
        .map((article) => within(article).getByRole('heading').textContent)

    // Default pacing sort: EXCEEDED (Lazer) -> WARNING (Alimentação) -> ON_TRACK (Moradia)
    expect(getCardHeadings()).toEqual(['Lazer', 'Alimentação', 'Moradia'])

    // Switch to category order
    const sortTrigger = screen.getByRole('combobox', {
      name: /ordenar orçamentos/i,
    })
    await user.click(sortTrigger)
    await user.click(
      screen.getByRole('option', { name: 'Ordem das categorias' })
    )

    expect(getCardHeadings()).toEqual(['Moradia', 'Lazer', 'Alimentação'])
  })

  it('filters items by status pills and lets user reset empty filter', async () => {
    const user = userEvent.setup()

    queryState.data = makeCurrentOverview([
      makeItem({
        id: 'b-1',
        categoryId: 'cat-1',
        displayName: 'Lazer',
        status: 'EXCEEDED',
        consumedRatio: 1.1,
        exceededCents: 10000,
        remainingCents: 0,
      }),
      makeItem({
        id: 'b-2',
        categoryId: 'cat-2',
        displayName: 'Transporte',
        status: 'ON_TRACK',
        consumedRatio: 0.4,
      }),
    ])

    renderPage()

    const filterGroup = screen.getByRole('group', {
      name: /filtrar orçamentos por status/i,
    })

    await user.click(
      within(filterGroup).getByRole('button', { name: /Estourado/i })
    )
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Lazer' })).toBeInTheDocument()

    await user.click(
      within(filterGroup).getByRole('button', { name: /Limite atingido/i })
    )
    expect(
      screen.getByText('Nenhum orçamento com este status.')
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mostrar todos' }))
    expect(screen.getAllByRole('article')).toHaveLength(2)
  })

  it('locks editing in PAST months by default and unlocks via toggle button', async () => {
    const user = userEvent.setup()

    queryState.data = {
      object: 'budget.overview',
      yearMonth: '2026-10',
      periodType: 'PAST',
      calendar: {
        timezone: 'America/Sao_Paulo',
        referenceDate: '2026-12-08',
        daysInMonth: 31,
        dayOfMonth: 31,
        remainingDays: 0,
        timeElapsedRatio: 1,
      },
      summary: {
        object: 'budget.summary.past',
        totalBudgetedCents: 100000,
        totalSpentEffectiveCents: 90000,
        totalCommittedPendingCents: 0,
        totalConsumedCents: 90000,
        totalRemainingCents: 10000,
        totalExceededCents: 0,
        netVarianceCents: 10000,
        budgetsCount: 1,
        exceededBudgetsCount: 0,
      },
      items: [
        makeItem({
          id: 'b-past',
          categoryId: 'cat-1',
          displayName: 'Alimentação',
          yearMonth: '2026-10',
          status: 'ON_TRACK',
        }),
      ],
    }

    renderPage('/budgets?month=2026-10')

    expect(queryState.useBudgetsOverviewSpy).toHaveBeenCalledWith('2026-10')
    expect(screen.getByText('Mês encerrado')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /novo orçamento/i })
    ).toBeDisabled()

    await user.click(
      screen.getByRole('button', { name: /mais opções de orçamentos/i })
    )
    expect(
      screen.getByRole('menuitem', { name: /copiar mês/i })
    ).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Escape}')

    await user.click(
      screen.getByRole('button', { name: /desbloquear edição retroativa/i })
    )

    expect(
      screen.getByRole('button', { name: /novo orçamento/i })
    ).toBeEnabled()
    await user.click(
      screen.getByRole('button', { name: /mais opções de orçamentos/i })
    )
    expect(
      screen.getByRole('menuitem', { name: /copiar mês/i })
    ).not.toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: /bloquear edição/i }))
    expect(
      screen.getByRole('button', { name: /novo orçamento/i })
    ).toBeDisabled()
  })

  it('renders Safe-to-Spend hero and empty state CTAs when there are no budgets yet', async () => {
    const user = userEvent.setup()
    queryState.data = makeCurrentOverview([])

    renderPage()

    expect(screen.getByText('Livre para gastar hoje')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /criar primeiro orçamento/i })
    ).toBeInTheDocument()

    const copyBtn = screen.getByRole('button', {
      name: /copiar do mês anterior/i,
    })
    expect(copyBtn).toBeInTheDocument()

    await user.click(copyBtn)
    expect(
      screen.getByRole('dialog')
    ).toBeInTheDocument()
  })
})
