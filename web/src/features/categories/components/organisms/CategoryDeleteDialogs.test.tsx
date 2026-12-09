import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_ERROR_CODES } from '@/shared/errors'
import type { Category, CategoryTreeItem } from '../../types/category.types'
import { CategoryDeleteDialogs } from './CategoryDeleteDialogs'

const ROOT_FOOD_ID = '11111111-1111-4111-8111-111111111111'
const ROOT_TRANSPORT_ID = '22222222-2222-4222-8222-222222222222'
const CHILD_MARKET_ID = '33333333-3333-4333-8333-333333333333'
const CHILD_DELIVERY_ID = '44444444-4444-4444-8444-444444444444'
const CHILD_UBER_ID = '55555555-5555-4555-8555-555555555555'

const mutationState = vi.hoisted(() => ({
  deleteCategory: vi.fn(),
  deleteWithMerge: vi.fn(),
  resetDelete: vi.fn(),
  resetMerge: vi.fn(),
  deleteError: null as unknown,
  mergeError: null as unknown,
}))

const queryState = vi.hoisted(() => ({
  targets: [] as CategoryTreeItem[],
  isLoading: false,
  useCategoriesSpy: vi.fn(),
}))

vi.mock('../../api/mutations', () => ({
  useDeleteCategory: () => ({
    mutate: mutationState.deleteCategory,
    reset: mutationState.resetDelete,
    error: mutationState.deleteError,
    isPending: false,
  }),
  useDeleteCategoryWithMerge: () => ({
    mutate: mutationState.deleteWithMerge,
    reset: mutationState.resetMerge,
    error: mutationState.mergeError,
    isPending: false,
  }),
}))

vi.mock('../../api/queries', () => ({
  useCategories: (params: unknown, options: unknown) => {
    queryState.useCategoriesSpy(params, options)
    return {
      data: {
        data: queryState.targets,
        meta: {
          total: queryState.targets.length,
          page: 1,
          limit: 100,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
      isLoading: queryState.isLoading,
    }
  },
}))

beforeAll(() => {
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = vi.fn()
  }
})

const createCategory = (overrides: Partial<Category> = {}): Category => ({
  object: 'category.item',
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
  ...overrides,
})

const makeApiError = (
  code: string,
  statusCode = 409,
  details: Record<string, unknown> | null = null
) => ({
  isAxiosError: true,
  response: {
    status: statusCode,
    data: {
      statusCode,
      code,
      message: 'technical detail must stay hidden',
      path: '/categories',
      timestamp: '2026-12-04T12:00:00.000Z',
      details,
    },
  },
})

const createTargetTree = (): CategoryTreeItem[] => [
  {
    ...createCategory({
      object: 'category.tree_item',
      id: ROOT_FOOD_ID,
      name: 'alimentacao',
      displayName: 'Alimentação',
      colorToken: 'orange',
      iconKey: 'utensils',
    }),
    parentId: null,
    children: [
      createCategory({
        id: CHILD_MARKET_ID,
        parentId: ROOT_FOOD_ID,
        name: 'supermercado',
        displayName: 'Supermercado',
        colorToken: null,
        iconKey: null,
      }),
      createCategory({
        id: CHILD_DELIVERY_ID,
        parentId: ROOT_FOOD_ID,
        name: 'delivery',
        displayName: 'Delivery',
        colorToken: null,
        iconKey: null,
      }),
    ],
  },
  {
    ...createCategory({
      object: 'category.tree_item',
      id: ROOT_TRANSPORT_ID,
      name: 'transporte',
      displayName: 'Transporte',
      colorToken: 'blue',
      iconKey: 'car',
    }),
    parentId: null,
    children: [
      createCategory({
        id: CHILD_UBER_ID,
        parentId: ROOT_TRANSPORT_ID,
        name: 'uber',
        displayName: 'Uber',
        colorToken: null,
        iconKey: null,
      }),
    ],
  },
]

describe('CategoryDeleteDialogs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mutationState.deleteError = null
    mutationState.mergeError = null
    queryState.isLoading = false
    queryState.targets = createTargetTree()
  })

  it('mantém a query de destinos de merge lazy (enabled: false) fora do modo merge', () => {
    const category = createCategory()

    const { rerender } = render(
      <CategoryDeleteDialogs state={null} onStateChange={vi.fn()} />
    )
    expect(queryState.useCategoriesSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'EXPENSE', includeArchived: false }),
      { enabled: false }
    )

    rerender(
      <CategoryDeleteDialogs
        state={{ mode: 'confirm', category }}
        onStateChange={vi.fn()}
      />
    )
    expect(queryState.useCategoriesSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'EXPENSE', includeArchived: false }),
      { enabled: false }
    )

    rerender(
      <CategoryDeleteDialogs
        state={{ mode: 'merge', category }}
        onStateChange={vi.fn()}
      />
    )
    expect(queryState.useCategoriesSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'EXPENSE', includeArchived: false }),
      { enabled: true }
    )
  })

  it('bloqueia exclusão na confirmação quando hasKnownChildren é true', () => {
    const category = createCategory()

    render(
      <CategoryDeleteDialogs
        state={{ mode: 'confirm', category, hasKnownChildren: true }}
        onStateChange={vi.fn()}
      />
    )

    const alertDialog = screen.getByRole('alertdialog')
    expect(
      within(alertDialog).getByText(
        /lançamentos, orçamentos ou subcategorias vinculados/i
      )
    ).toBeInTheDocument()
    expect(
      within(alertDialog).getByText(
        /Esta categoria possui subcategorias vinculadas/i
      )
    ).toBeInTheDocument()
    expect(
      within(alertDialog).getByRole('button', { name: 'Excluir' })
    ).toBeDisabled()
  })

  it('mantém AlertDialog aberto com ApiErrorAlert quando backend retorna CATEGORY_HAS_SUBCATEGORIES sem abrir merge', async () => {
    const user = userEvent.setup()
    const onStateChange = vi.fn()
    const category = createCategory()
    const error = makeApiError(API_ERROR_CODES.categoryHasSubcategories, 409)

    mutationState.deleteCategory.mockImplementation((_id, options) => {
      options?.onError?.(error)
    })

    const { rerender } = render(
      <CategoryDeleteDialogs
        state={{ mode: 'confirm', category }}
        onStateChange={onStateChange}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Excluir' }))

    expect(onStateChange).not.toHaveBeenCalled()

    mutationState.deleteError = error
    rerender(
      <CategoryDeleteDialogs
        state={{ mode: 'confirm', category }}
        onStateChange={onStateChange}
      />
    )

    const alertDialog = screen.getByRole('alertdialog')
    expect(
      within(alertDialog).getByText('Esta categoria possui subcategorias')
    ).toBeInTheDocument()
    expect(
      within(alertDialog).queryByRole('button', {
        name: 'Mover para outra categoria',
      })
    ).not.toBeInTheDocument()
  })

  it('mantém AlertDialog aberto com erro contextual e CTA Mover para outra categoria quando backend retorna CATEGORY_HAS_BUDGETS', async () => {
    const user = userEvent.setup()
    const onStateChange = vi.fn()
    const category = createCategory()
    const hasBudgetsError = makeApiError(
      API_ERROR_CODES.categoryHasBudgets,
      409,
      { budgetsCount: 3 }
    )

    mutationState.deleteCategory.mockImplementation((_id, options) => {
      options?.onError?.(hasBudgetsError)
    })

    const { rerender } = render(
      <CategoryDeleteDialogs
        state={{ mode: 'confirm', category }}
        onStateChange={onStateChange}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Excluir' }))
    expect(onStateChange).not.toHaveBeenCalled()

    mutationState.deleteError = hasBudgetsError
    rerender(
      <CategoryDeleteDialogs
        state={{ mode: 'confirm', category }}
        onStateChange={onStateChange}
      />
    )

    const alertDialog = screen.getByRole('alertdialog')
    expect(
      within(alertDialog).getByText(
        'Esta categoria possui orçamentos vinculados'
      )
    ).toBeInTheDocument()
    expect(
      within(alertDialog).getByText(
        /Esta categoria possui 3 orçamentos vinculados/i
      )
    ).toBeInTheDocument()

    const moveButton = within(alertDialog).getByRole('button', {
      name: 'Mover para outra categoria',
    })
    await user.click(moveButton)

    expect(mutationState.resetDelete).toHaveBeenCalledTimes(1)
    expect(onStateChange).toHaveBeenCalledWith({
      mode: 'merge',
      category,
    })
  })

  it('transiciona para merge em CATEGORY_HAS_TRANSACTIONS e permite buscar/selecionar o próprio pai ou outra subcategoria', async () => {
    const user = userEvent.setup()
    const onStateChange = vi.fn()
    const subcategory = createCategory({
      id: CHILD_MARKET_ID,
      parentId: ROOT_FOOD_ID,
      name: 'supermercado',
      displayName: 'Supermercado',
    })
    const hasTxError = makeApiError(API_ERROR_CODES.categoryHasTransactions, 409)

    mutationState.deleteCategory.mockImplementation((_id, options) => {
      options?.onError?.(hasTxError)
    })

    const { rerender } = render(
      <CategoryDeleteDialogs
        state={{ mode: 'confirm', category: subcategory }}
        onStateChange={onStateChange}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Excluir' }))
    expect(onStateChange).toHaveBeenCalledWith({
      mode: 'merge',
      category: subcategory,
    })

    rerender(
      <CategoryDeleteDialogs
        state={{ mode: 'merge', category: subcategory }}
        onStateChange={onStateChange}
      />
    )

    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByRole('heading', {
        name: 'Mover lançamentos e orçamentos',
      })
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(
        /para receber os lançamentos e os orçamentos sem conflito de Supermercado/i
      )
    ).toBeInTheDocument()

    // Source subcategory excluded; own parent included and badged as "Categoria principal"
    expect(
      within(dialog).queryByRole('option', { name: /Supermercado/i })
    ).not.toBeInTheDocument()
    const ownParentOption = within(dialog).getByRole('option', {
      name: /^Alimentação/i,
    })
    expect(
      within(ownParentOption).getByText('Categoria principal')
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('option', { name: /Delivery/i })
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('option', { name: /Uber/i })
    ).toBeInTheDocument()

    const searchInput = within(dialog).getByPlaceholderText(
      'Buscar categoria ou subcategoria destino...'
    )
    await user.type(searchInput, 'Uber')
    const uberOption = within(dialog).getByRole('option', { name: /Uber/i })
    await user.click(uberOption)

    expect(
      within(dialog).getByText('Transporte › Uber')
    ).toBeInTheDocument()

    await user.click(
      within(dialog).getByRole('button', { name: 'Mover e excluir' })
    )

    expect(mutationState.deleteWithMerge).toHaveBeenCalledWith(
      {
        categoryId: CHILD_MARKET_ID,
        dto: { targetCategoryId: CHILD_UBER_ID },
      },
      expect.any(Object)
    )
  })

  it('exibe meses em conflito no diálogo de merge para CATEGORY_MERGE_BUDGET_CONFLICT', () => {
    const category = createCategory()
    mutationState.mergeError = makeApiError(
      API_ERROR_CODES.categoryMergeBudgetConflict,
      409,
      { conflictingYearMonths: ['2026-12', '2027-01'] }
    )

    render(
      <CategoryDeleteDialogs
        state={{ mode: 'merge', category }}
        onStateChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByText('Conflito de orçamentos ao mesclar')
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(/12\/2026, 01\/2027/)
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByText(/technical detail/i)
    ).not.toBeInTheDocument()
  })

  it('exibe meses em conflito no diálogo de merge para CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED', () => {
    const category = createCategory()
    mutationState.mergeError = makeApiError(
      API_ERROR_CODES.categoryMergeBudgetLimitExceeded,
      409,
      {
        conflicts: [
          { yearMonth: '2026-12' },
          { yearMonth: '2027-02' },
        ],
      }
    )

    render(
      <CategoryDeleteDialogs
        state={{ mode: 'merge', category }}
        onStateChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByText('Mesclagem excede o limite do orçamento')
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(/12\/2026, 02\/2027/)
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByText(/technical detail/i)
    ).not.toBeInTheDocument()
  })

  it('exibe orientação vazia e desabilita Mover e excluir quando não há destinos elegíveis', () => {
    const onlyCategory = createCategory({
      id: ROOT_FOOD_ID,
      displayName: 'Alimentação',
    })
    queryState.targets = [
      {
        ...onlyCategory,
        object: 'category.tree_item',
        parentId: null,
        children: [],
      },
    ]

    render(
      <CategoryDeleteDialogs
        state={{ mode: 'merge', category: onlyCategory }}
        onStateChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByText(/Nenhuma categoria ativa do mesmo tipo/i)
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('button', { name: 'Mover e excluir' })
    ).toBeDisabled()
  })
})
