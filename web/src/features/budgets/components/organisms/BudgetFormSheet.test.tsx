import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CategoryTreeItem } from '@/features/categories'
import { API_ERROR_CODES } from '@/shared/errors'
import type { BudgetOverviewItem } from '../../types/budget.types'
import { BudgetFormSheet } from './BudgetFormSheet'

const ROOT_FOOD_ID = '11111111-1111-4111-8111-111111111111'
const CHILD_MARKET_ID = '22222222-2222-4222-8222-222222222222'
const CHILD_DELIVERY_ID = '33333333-3333-4333-8333-333333333333'
const ROOT_TRANSPORT_ID = '44444444-4444-4444-8444-444444444444'

const mutationState = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  resetCreate: vi.fn(),
  resetUpdate: vi.fn(),
  createError: null as unknown,
  updateError: null as unknown,
}))

const categoriesQueryState = vi.hoisted(() => ({
  data: [] as CategoryTreeItem[],
  isLoading: false,
}))

vi.mock('../../api/mutations', () => ({
  useCreateBudget: () => ({
    mutate: mutationState.create,
    reset: mutationState.resetCreate,
    error: mutationState.createError,
    isPending: false,
  }),
  useUpdateBudget: () => ({
    mutate: mutationState.update,
    reset: mutationState.resetUpdate,
    error: mutationState.updateError,
    isPending: false,
  }),
}))

vi.mock('@/features/categories', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/categories')>()
  return {
    ...actual,
    useCategories: () => ({
      data: {
        data: categoriesQueryState.data,
        meta: {
          total: categoriesQueryState.data.length,
          page: 1,
          limit: 100,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
      isLoading: categoriesQueryState.isLoading,
    }),
  }
})

beforeAll(() => {
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = vi.fn()
  }
})

const makeCategoryTree = (): CategoryTreeItem[] => [
  {
    object: 'category.tree_item',
    id: ROOT_FOOD_ID,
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
    children: [
      {
        object: 'category.item',
        id: CHILD_MARKET_ID,
        parentId: ROOT_FOOD_ID,
        name: 'mercado',
        displayName: 'Mercado',
        description: null,
        type: 'EXPENSE',
        colorToken: null,
        iconKey: null,
        isSystem: false,
        includeInReports: true,
        isArchived: false,
        archivedAt: null,
        sortOrder: 1,
        isEditable: true,
        isVisibleInManagement: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        object: 'category.item',
        id: CHILD_DELIVERY_ID,
        parentId: ROOT_FOOD_ID,
        name: 'delivery',
        displayName: 'Delivery',
        description: null,
        type: 'EXPENSE',
        colorToken: null,
        iconKey: null,
        isSystem: false,
        includeInReports: true,
        isArchived: false,
        archivedAt: null,
        sortOrder: 2,
        isEditable: true,
        isVisibleInManagement: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  },
  {
    object: 'category.tree_item',
    id: ROOT_TRANSPORT_ID,
    parentId: null,
    name: 'transporte',
    displayName: 'Transporte',
    description: null,
    type: 'EXPENSE',
    colorToken: 'blue',
    iconKey: 'car',
    isSystem: false,
    includeInReports: true,
    isArchived: false,
    archivedAt: null,
    sortOrder: 2,
    isEditable: true,
    isVisibleInManagement: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    children: [],
  },
]

const makeBudgetItem = (
  overrides: Partial<BudgetOverviewItem> = {}
): BudgetOverviewItem => ({
  object: 'budget.item',
  id: 'budget-food',
  categoryId: ROOT_FOOD_ID,
  yearMonth: '2026-12',
  limitCents: 100000,
  spentEffectiveCents: 30000,
  committedPendingCents: 0,
  consumedTotalCents: 30000,
  remainingCents: 70000,
  exceededCents: 0,
  consumedRatio: 0.3,
  status: 'ON_TRACK',
  dailyAllowanceCents: 3000,
  transactionCount: 3,
  averageTicketCents: 10000,
  subcategoriesAllocatedCents: 40000,
  subcategoriesUnallocatedCents: 60000,
  category: {
    id: ROOT_FOOD_ID,
    displayName: 'Alimentação',
    colorToken: 'orange',
    iconKey: 'utensils',
    isArchived: false,
    parent: null,
  },
  subcategories: [
    {
      object: 'budget.item',
      id: 'budget-market',
      categoryId: CHILD_MARKET_ID,
      yearMonth: '2026-12',
      limitCents: 40000,
      spentEffectiveCents: 20000,
      committedPendingCents: 0,
      consumedTotalCents: 20000,
      remainingCents: 20000,
      exceededCents: 0,
      consumedRatio: 0.5,
      status: 'ON_TRACK',
      dailyAllowanceCents: 1000,
      transactionCount: 2,
      averageTicketCents: 10000,
      subcategoriesAllocatedCents: null,
      subcategoriesUnallocatedCents: null,
      category: {
        id: CHILD_MARKET_ID,
        displayName: 'Mercado',
        colorToken: null,
        iconKey: null,
        isArchived: false,
        parent: {
          id: ROOT_FOOD_ID,
          displayName: 'Alimentação',
          colorToken: 'orange',
          iconKey: 'utensils',
          isArchived: false,
        },
      },
      subcategories: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
})

describe('BudgetFormSheet', () => {
  beforeEach(() => {
    mutationState.create.mockReset()
    mutationState.update.mockReset()
    mutationState.resetCreate.mockReset()
    mutationState.resetUpdate.mockReset()
    mutationState.createError = null
    mutationState.updateError = null
    categoriesQueryState.data = makeCategoryTree()
    categoriesQueryState.isLoading = false
  })

  it('creates a new budget for an unbudgeted expense category', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()

    render(
      <BudgetFormSheet
        state={{ mode: 'create' }}
        yearMonth="2026-12"
        overviewItems={[makeBudgetItem()]}
        onOpenChange={onOpenChange}
      />
    )

    await user.click(screen.getByRole('combobox', { name: /categoria do orçamento/i }))
    await user.click(screen.getByText('Transporte'))

    const limitInput = screen.getByLabelText(/limite mensal/i)
    await user.click(limitInput)
    await user.keyboard('50000')

    await user.click(screen.getByRole('button', { name: /criar orçamento/i }))

    await waitFor(() => {
      expect(mutationState.create).toHaveBeenCalledWith(
        {
          categoryId: ROOT_TRANSPORT_ID,
          yearMonth: '2026-12',
          limitCents: 50000,
        },
        expect.any(Object)
      )
    })
  })

  it('shows live parent ceiling guidance when creating a subcategory budget and warns when exceeded', async () => {
    const user = userEvent.setup()

    render(
      <BudgetFormSheet
        state={{ mode: 'create', initialParentCategoryId: ROOT_FOOD_ID }}
        yearMonth="2026-12"
        overviewItems={[makeBudgetItem()]}
        onOpenChange={vi.fn()}
      />
    )

    expect(screen.getByText(/Sub-limite em/i)).toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: /categoria do orçamento/i }))
    await user.click(screen.getByText('Delivery'))

    expect(
      screen.getByText(/Disponível no teto de Alimentação/i)
    ).toBeInTheDocument()
    expect(screen.getByText(/600,00/)).toBeInTheDocument()

    const limitInput = screen.getByLabelText(/limite mensal/i)
    await user.click(limitInput)
    await user.keyboard('70000')

    expect(
      screen.getByText(/ultrapassa o teto disponível/i)
    ).toBeInTheDocument()
  })

  it('edits an existing parent budget, shows children sum guidance, and submits update', async () => {
    const user = userEvent.setup()
    const foodItem = makeBudgetItem()

    render(
      <BudgetFormSheet
        state={{ mode: 'edit', item: foodItem }}
        yearMonth="2026-12"
        overviewItems={[foodItem]}
        onOpenChange={vi.fn()}
      />
    )

    expect(screen.getByText('Editar limite do orçamento')).toBeInTheDocument()
    expect(screen.getByText('Alimentação')).toBeInTheDocument()
    expect(
      screen.getByText(/Soma das subcategorias neste mês/i)
    ).toBeInTheDocument()
    expect(screen.getByText(/400,00/)).toBeInTheDocument()

    const limitInput = screen.getByLabelText(/limite mensal/i)
    await user.click(limitInput)
    await user.keyboard('{Control>}a{/Control}30000')

    expect(
      screen.getByText(/está abaixo da soma das subcategorias/i)
    ).toBeInTheDocument()

    await user.keyboard('{Control>}a{/Control}120000')
    await user.click(screen.getByRole('button', { name: /salvar alteração/i }))

    await waitFor(() => {
      expect(mutationState.update).toHaveBeenCalledWith(
        {
          budgetId: 'budget-food',
          dto: { limitCents: 120000 },
        },
        expect.any(Object)
      )
    })
  })

  it('apaga o limite até esvaziar no modo de edição sem voltar ao valor salvo', async () => {
    const user = userEvent.setup()
    const foodItem = makeBudgetItem()

    render(
      <BudgetFormSheet
        state={{ mode: 'edit', item: foodItem }}
        yearMonth="2026-12"
        overviewItems={[foodItem]}
        onOpenChange={vi.fn()}
      />
    )

    const limitInput = screen.getByLabelText(/limite mensal/i)
    await user.click(limitInput)
    await user.keyboard('{Backspace>12/}')

    expect(limitInput).toHaveValue('')

    await user.click(screen.getByRole('button', { name: /salvar alteração/i }))

    expect(
      await screen.findByText('Informe um limite maior que R$ 0,00.')
    ).toBeInTheDocument()
    expect(mutationState.update).not.toHaveBeenCalled()

    await user.click(limitInput)

    await user.keyboard('2500')

    expect(limitInput).toHaveDisplayValue(/^R\$\s25,00$/)
  })

  it('renders ApiErrorAlert for 409 BUDGET_PARENT_LIMIT_EXCEEDED conflicts', () => {
    mutationState.createError = {
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          statusCode: 409,
          code: API_ERROR_CODES.budgetParentLimitExceeded,
          message: 'technical error',
          path: '/budgets',
          timestamp: '2026-12-08T12:00:00.000Z',
          details: {
            parentLimitCents: 100000,
            availableForChildrenCents: 60000,
          },
        },
      },
    }

    render(
      <BudgetFormSheet
        state={{ mode: 'create', initialParentCategoryId: ROOT_FOOD_ID }}
        yearMonth="2026-12"
        overviewItems={[makeBudgetItem()]}
        onOpenChange={vi.fn()}
      />
    )

    const alert = screen.getByRole('alert')
    expect(alert).toBeInTheDocument()
    expect(alert.textContent).toContain('600,00')
  })

  it('preserves form open and typed limit with safe copy on 503 DATABASE_UNAVAILABLE', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const sheetState = { mode: 'create' as const }
    const overviewItems = [makeBudgetItem()]
    const serviceUnavailableError = {
      isAxiosError: true,
      response: {
        status: 503,
        headers: {
          'retry-after': '5',
        },
        data: {
          statusCode: 503,
          code: API_ERROR_CODES.databaseUnavailable,
          message:
            'Service temporarily unavailable. PostgreSQL connection refused.',
          path: '/budgets',
          timestamp: '2026-12-16T12:00:00.000Z',
          details: null,
        },
      },
    }

    mutationState.create.mockImplementation((_payload, options) => {
      mutationState.createError = serviceUnavailableError
      options?.onError?.(serviceUnavailableError)
    })

    const { rerender } = render(
      <BudgetFormSheet
        state={sheetState}
        yearMonth="2026-12"
        overviewItems={overviewItems}
        onOpenChange={onOpenChange}
      />
    )

    await user.click(
      screen.getByRole('combobox', { name: /categoria do orçamento/i })
    )
    await user.click(screen.getByText('Transporte'))

    const limitInput = screen.getByLabelText(/limite mensal/i)
    await user.click(limitInput)
    await user.keyboard('50000')

    expect(limitInput).toHaveDisplayValue(/^R\$\s500,00$/)

    await user.click(screen.getByRole('button', { name: /criar orçamento/i }))

    await waitFor(() => {
      expect(mutationState.create).toHaveBeenCalledTimes(1)
    })

    rerender(
      <BudgetFormSheet
        state={sheetState}
        yearMonth="2026-12"
        overviewItems={overviewItems}
        onOpenChange={onOpenChange}
      />
    )

    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(screen.getByLabelText(/limite mensal/i)).toHaveDisplayValue(
      /^R\$\s500,00$/
    )

    const alert = screen.getByRole('alert')
    expect(alert).toBeInTheDocument()
    expect(alert.textContent).toContain('Serviço temporariamente indisponível')
    expect(alert.textContent).not.toContain('503')
    expect(alert.textContent).not.toContain('DATABASE_UNAVAILABLE')
    expect(alert.textContent).not.toContain('PostgreSQL')
    expect(alert.textContent).not.toContain('Service temporarily unavailable')
  })
})
