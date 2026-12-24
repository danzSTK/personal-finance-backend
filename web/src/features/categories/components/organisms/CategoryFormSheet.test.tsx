import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_ERROR_CODES } from '@/shared/errors'
import type { Category, CategoryTreeItem } from '../../types/category.types'
import { CategoryFormSheet } from './CategoryFormSheet'

const ROOT_FOOD_ID = '11111111-1111-4111-8111-111111111111'
const ROOT_TRANSPORT_ID = '22222222-2222-4222-8222-222222222222'
const CHILD_MARKET_ID = '33333333-3333-4333-8333-333333333333'

const mutationState = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  resetCreate: vi.fn(),
  resetUpdate: vi.fn(),
  createError: null as unknown,
  updateError: null as unknown,
}))

const queryState = vi.hoisted(() => ({
  parents: [] as CategoryTreeItem[],
  isLoadingParents: false,
  useCategoriesSpy: vi.fn(),
}))

vi.mock('../../api/mutations', () => ({
  useCreateCategory: () => ({
    mutate: mutationState.create,
    reset: mutationState.resetCreate,
    error: mutationState.createError,
    isPending: false,
  }),
  useUpdateCategory: () => ({
    mutate: mutationState.update,
    reset: mutationState.resetUpdate,
    error: mutationState.updateError,
    isPending: false,
  }),
}))

vi.mock('../../api/queries', () => ({
  useCategories: (params: unknown, options: unknown) => {
    queryState.useCategoriesSpy(params, options)
    return {
      data: {
        data: queryState.parents,
        meta: {
          total: queryState.parents.length,
          page: 1,
          limit: 100,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
      isLoading: queryState.isLoadingParents,
    }
  },
  useCategoryMetadata: () => ({
    data: undefined,
  }),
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

const createRoot = (
  overrides: Partial<CategoryTreeItem> = {}
): CategoryTreeItem => ({
  ...createCategory({
    object: 'category.tree_item',
    ...overrides,
  }),
  parentId: null,
  children: overrides.children ?? [],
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
      message: 'technical message must not leak',
      path: '/categories',
      timestamp: '2026-12-04T12:00:00.000Z',
      details,
    },
  },
})

describe('CategoryFormSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mutationState.createError = null
    mutationState.updateError = null
    queryState.isLoadingParents = false
    queryState.parents = [
      createRoot({
        id: ROOT_FOOD_ID,
        name: 'alimentacao',
        displayName: 'Alimentação',
        colorToken: 'blue',
        iconKey: 'utensils',
        includeInReports: false,
      }),
      createRoot({
        id: ROOT_TRANSPORT_ID,
        name: 'transporte',
        displayName: 'Transporte',
        colorToken: 'emerald',
        iconKey: 'car',
        includeInReports: true,
      }),
    ]
  })

  it('mantém largura total no mobile/sm:max-w-xl e proporções uniformes no seletor de ícones', () => {
    render(
      <CategoryFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        onOpenChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('data-side', 'right')
    expect(dialog).toHaveClass('w-full', 'sm:max-w-xl')
    expect(dialog).not.toHaveClass('w-3/4', 'sm:max-w-sm')

    const creditCardButton = within(dialog).getByRole('button', {
      name: 'Cartão de crédito',
    })
    expect(creditCardButton).toHaveClass('h-11', 'w-full', 'min-w-0')
    expect(creditCardButton).not.toHaveClass('min-h-11')

    const labelSpan = within(creditCardButton).getByText('Cartão de crédito')
    expect(labelSpan).toHaveClass('min-w-0', 'truncate')

    const iconSvg = creditCardButton.querySelector('svg')
    expect(iconSvg).toHaveClass('h-4', 'w-4', 'shrink-0')

    const moreIconsButton = within(dialog).getByRole('button', {
      name: 'Mais ícones',
    })
    expect(moreIconsButton).toHaveClass('h-11', 'w-full')
    expect(moreIconsButton).not.toHaveClass('h-8', 'min-h-11')
  })

  it('cria subcategoria herdando visual e includeInReports da categoria pai e chama onCreated', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const onCreated = vi.fn()
    const parent = queryState.parents[0]

    mutationState.create.mockImplementation((dto, options) => {
      options?.onSuccess?.(
        createCategory({
          id: CHILD_MARKET_ID,
          parentId: dto.parentId ?? null,
          displayName: dto.displayName,
          colorToken: dto.colorToken ?? null,
          iconKey: dto.iconKey ?? null,
          includeInReports: dto.includeInReports ?? true,
        })
      )
    })

    render(
      <CategoryFormSheet
        state={{ mode: 'create', type: 'EXPENSE', initialParent: parent }}
        onOpenChange={onOpenChange}
        onCreated={onCreated}
      />
    )

    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByRole('heading', { name: 'Nova subcategoria' })
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('combobox', { name: 'Categoria pai' })
    ).toHaveTextContent('Alimentação')

    const inheritColorButton = within(dialog).getByRole('button', {
      name: /Herdar da categoria pai para cor/i,
    })
    const inheritIconButton = within(dialog).getByRole('button', {
      name: /Herdar da categoria pai para ícone/i,
    })
    expect(inheritColorButton).toHaveAttribute('aria-pressed', 'true')
    expect(inheritIconButton).toHaveAttribute('aria-pressed', 'true')
    expect(within(inheritColorButton).getByText('Azul')).toBeInTheDocument()
    expect(
      within(inheritIconButton).getByText('Alimentação')
    ).toBeInTheDocument()

    const includeInReportsCheckbox = within(dialog).getByRole('checkbox')
    expect(includeInReportsCheckbox).not.toBeChecked()

    await user.type(
      within(dialog).getByPlaceholderText(/Supermercado/i),
      'Supermercado'
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar subcategoria' })
    )

    await waitFor(() => {
      expect(mutationState.create).toHaveBeenCalledTimes(1)
    })

    expect(mutationState.create.mock.calls[0][0]).toEqual({
      parentId: ROOT_FOOD_ID,
      displayName: 'Supermercado',
      type: 'EXPENSE',
      description: null,
      colorToken: null,
      iconKey: null,
      includeInReports: false,
      sortOrder: 0,
    })
    expect(onCreated).toHaveBeenCalledWith(
      expect.objectContaining({
        id: CHILD_MARKET_ID,
        parentId: ROOT_FOOD_ID,
      })
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('permite sobrescrever cor e ícone da subcategoria e retornar para herança visual', async () => {
    const user = userEvent.setup()
    const parent = queryState.parents[0]

    render(
      <CategoryFormSheet
        state={{ mode: 'create', type: 'EXPENSE', initialParent: parent }}
        onOpenChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    await user.type(
      within(dialog).getByPlaceholderText(/Supermercado/i),
      'Padaria'
    )

    await user.click(
      within(dialog).getByRole('button', { name: 'Cor Vermelho' })
    )
    await user.click(within(dialog).getByRole('button', { name: 'Carteira' }))

    const inheritColorButton = within(dialog).getByRole('button', {
      name: /Herdar da categoria pai para cor/i,
    })
    const inheritIconButton = within(dialog).getByRole('button', {
      name: /Herdar da categoria pai para ícone/i,
    })
    expect(inheritColorButton).toHaveAttribute('aria-pressed', 'false')
    expect(inheritIconButton).toHaveAttribute('aria-pressed', 'false')

    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar subcategoria' })
    )

    await waitFor(() => {
      expect(mutationState.create).toHaveBeenCalledTimes(1)
    })
    expect(mutationState.create.mock.calls[0][0]).toMatchObject({
      parentId: ROOT_FOOD_ID,
      colorToken: 'red',
      iconKey: 'wallet',
    })

    await user.click(inheritColorButton)
    await user.click(inheritIconButton)
    expect(inheritColorButton).toHaveAttribute('aria-pressed', 'true')
    expect(inheritIconButton).toHaveAttribute('aria-pressed', 'true')

    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar subcategoria' })
    )

    await waitFor(() => {
      expect(mutationState.create).toHaveBeenCalledTimes(2)
    })
    expect(mutationState.create.mock.calls[1][0]).toMatchObject({
      parentId: ROOT_FOOD_ID,
      colorToken: null,
      iconKey: null,
    })
  })

  it('alterna para herança ao escolher pai durante criação e restaura defaults ao voltar para principal', async () => {
    const user = userEvent.setup()

    render(
      <CategoryFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        onOpenChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    await user.type(
      within(dialog).getByPlaceholderText(/Alimentação/i),
      'Feira'
    )

    await user.click(
      within(dialog).getByRole('combobox', { name: 'Categoria pai' })
    )
    await user.click(screen.getByRole('option', { name: /Alimentação/i }))

    expect(
      within(dialog).getByRole('button', {
        name: /Herdar da categoria pai para cor/i,
      })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByRole('checkbox')).not.toBeChecked()

    await user.click(
      within(dialog).getByRole('combobox', { name: 'Categoria pai' })
    )
    await user.click(
      screen.getByRole('option', { name: /Nenhuma \(Categoria principal\)/i })
    )

    expect(
      within(dialog).queryByRole('button', {
        name: /Herdar da categoria pai para cor/i,
      })
    ).not.toBeInTheDocument()

    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar categoria' })
    )

    await waitFor(() => {
      expect(mutationState.create).toHaveBeenCalledTimes(1)
    })

    expect(mutationState.create.mock.calls[0][0]).toMatchObject({
      parentId: null,
      colorToken: 'orange',
      iconKey: 'receipt',
      includeInReports: true,
    })
  })

  it('acompanha os relatórios e o visual herdado a cada troca de categoria pai na criação', async () => {
    const user = userEvent.setup()

    render(
      <CategoryFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        onOpenChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    const chooseParent = async (name: RegExp) => {
      await user.click(
        within(dialog).getByRole('combobox', { name: 'Categoria pai' })
      )
      await user.click(screen.getByRole('option', { name }))
    }

    await chooseParent(/Alimentação/i)
    expect(within(dialog).getByRole('checkbox')).not.toBeChecked()

    await chooseParent(/Transporte/i)
    expect(within(dialog).getByRole('checkbox')).toBeChecked()

    await chooseParent(/Nenhuma \(Categoria principal\)/i)
    await chooseParent(/Alimentação/i)
    expect(within(dialog).getByRole('checkbox')).not.toBeChecked()
    for (const name of [
      /Herdar da categoria pai para cor/i,
      /Herdar da categoria pai para ícone/i,
    ]) {
      expect(within(dialog).getByRole('button', { name })).toHaveAttribute(
        'aria-pressed',
        'true'
      )
    }
  })

  it('preserva cor e relatórios escolhidos pelo usuário antes de selecionar o pai', async () => {
    const user = userEvent.setup()

    render(
      <CategoryFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        onOpenChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', { name: 'Cor Vermelho' })
    )
    await user.click(within(dialog).getByRole('checkbox'))

    await user.click(
      within(dialog).getByRole('combobox', { name: 'Categoria pai' })
    )
    await user.click(screen.getByRole('option', { name: /Transporte/i }))

    expect(
      within(dialog).getByRole('button', { name: 'Cor Vermelho' })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      within(dialog).getByRole('button', {
        name: /Herdar da categoria pai para ícone/i,
      })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByRole('checkbox')).not.toBeChecked()
  })

  it('mantém ícone e relatórios do usuário em qualquer troca de pai e volta a herdar a cor quando ele pede', async () => {
    const user = userEvent.setup()

    render(
      <CategoryFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        onOpenChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    const chooseParent = async (name: RegExp) => {
      await user.click(
        within(dialog).getByRole('combobox', { name: 'Categoria pai' })
      )
      await user.click(screen.getByRole('option', { name }))
    }
    const button = (name: string | RegExp) =>
      within(dialog).getByRole('button', { name })

    await user.click(button('Cor Vermelho'))
    await user.click(button('Banco'))
    await user.click(within(dialog).getByRole('checkbox'))

    await chooseParent(/Alimentação/i)
    await chooseParent(/Transporte/i)
    expect(within(dialog).getByRole('checkbox')).not.toBeChecked()
    expect(button('Banco')).toHaveAttribute('aria-pressed', 'true')

    await user.click(button(/Herdar da categoria pai para cor/i))
    await chooseParent(/Nenhuma \(Categoria principal\)/i)
    expect(within(dialog).getByRole('checkbox')).not.toBeChecked()

    await chooseParent(/Transporte/i)
    expect(button(/Herdar da categoria pai para cor/i)).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(button('Banco')).toHaveAttribute('aria-pressed', 'true')
  })

  it('esquece as escolhas anteriores ao reabrir o formulário', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <CategoryFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        onOpenChange={vi.fn()}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Cor Vermelho' }))

    rerender(<CategoryFormSheet state={null} onOpenChange={vi.fn()} />)
    rerender(
      <CategoryFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        onOpenChange={vi.fn()}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria pai' }))
    await user.click(screen.getByRole('option', { name: /Transporte/i }))

    expect(
      screen.getByRole('button', { name: /Herdar da categoria pai para cor/i })
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('permite mover subcategoria para outro pai ou promover para categoria principal na edição', async () => {
    const user = userEvent.setup()
    const foodParent = queryState.parents[0]
    const child = createCategory({
      id: CHILD_MARKET_ID,
      parentId: ROOT_FOOD_ID,
      name: 'mercado',
      displayName: 'Mercado',
      colorToken: null,
      iconKey: null,
    })

    render(
      <CategoryFormSheet
        state={{
          mode: 'edit',
          category: child,
          parent: foodParent,
          hasKnownChildren: false,
        }}
        onOpenChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByRole('heading', { name: 'Editar subcategoria' })
    ).toBeInTheDocument()

    await user.click(
      within(dialog).getByRole('combobox', { name: 'Categoria pai' })
    )
    await user.click(screen.getByRole('option', { name: /Transporte/i }))
    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar subcategoria' })
    )

    await waitFor(() => {
      expect(mutationState.update).toHaveBeenCalledTimes(1)
    })
    expect(mutationState.update.mock.calls[0][0]).toEqual({
      categoryId: CHILD_MARKET_ID,
      dto: expect.objectContaining({
        parentId: ROOT_TRANSPORT_ID,
        colorToken: null,
        iconKey: null,
      }),
    })

    await user.click(
      within(dialog).getByRole('combobox', { name: 'Categoria pai' })
    )
    await user.click(
      screen.getByRole('option', { name: /Nenhuma \(Categoria principal\)/i })
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar categoria' })
    )

    await waitFor(() => {
      expect(mutationState.update).toHaveBeenCalledTimes(2)
    })
    expect(mutationState.update.mock.calls[1][0]).toEqual({
      categoryId: CHILD_MARKET_ID,
      dto: expect.objectContaining({
        parentId: null,
        colorToken: 'blue',
        iconKey: 'utensils',
      }),
    })
  })

  it('bloqueia seleção de categoria pai ao editar raiz com subcategorias conhecidas', () => {
    const rootWithChildren = queryState.parents[0]

    render(
      <CategoryFormSheet
        state={{
          mode: 'edit',
          category: rootWithChildren,
          parent: null,
          hasKnownChildren: true,
        }}
        onOpenChange={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByRole('combobox', { name: 'Categoria pai' })
    ).toBeDisabled()
    expect(
      within(dialog).getByText(
        'Esta categoria possui subcategorias e não pode virar subcategoria.'
      )
    ).toBeInTheDocument()
  })

  it.each([
    [
      API_ERROR_CODES.categoryHierarchyDepthExceeded,
      'Limite de níveis atingido',
    ],
    [API_ERROR_CODES.categoryParentArchived, 'Categoria principal arquivada'],
  ])(
    'exibe ApiErrorAlert acionável para %s preservando os dados digitados',
    async (errorCode, expectedTitle) => {
      const user = userEvent.setup()
      const root = queryState.parents[0]

      const sheetState = {
        mode: 'create' as const,
        type: 'EXPENSE' as const,
        initialParent: root,
      }

      const { rerender } = render(
        <CategoryFormSheet state={sheetState} onOpenChange={vi.fn()} />
      )

      const dialog = screen.getByRole('dialog')
      const nameInput = within(dialog).getByPlaceholderText(/Supermercado/i)
      await user.type(nameInput, 'Restaurante')

      mutationState.createError = makeApiError(errorCode, 409)
      rerender(<CategoryFormSheet state={sheetState} onOpenChange={vi.fn()} />)

      expect(within(dialog).getByText(expectedTitle)).toBeInTheDocument()
      expect(
        within(dialog).queryByText(/technical message/i)
      ).not.toBeInTheDocument()
      expect(nameInput).toHaveValue('Restaurante')
    }
  )

  it('exibe ApiErrorAlert com meses em conflito para CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED ao mover categoria sob novo pai', async () => {
    const user = userEvent.setup()
    const foodParent = queryState.parents[0]
    const child = createCategory({
      id: CHILD_MARKET_ID,
      parentId: ROOT_FOOD_ID,
      name: 'mercado',
      displayName: 'Mercado',
      colorToken: null,
      iconKey: null,
    })
    const sheetState = {
      mode: 'edit' as const,
      category: child,
      parent: foodParent,
      hasKnownChildren: false,
    }

    const { rerender } = render(
      <CategoryFormSheet state={sheetState} onOpenChange={vi.fn()} />
    )

    const dialog = screen.getByRole('dialog')
    await user.click(
      within(dialog).getByRole('combobox', { name: 'Categoria pai' })
    )
    await user.click(screen.getByRole('option', { name: /Transporte/i }))
    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar subcategoria' })
    )

    await waitFor(() => {
      expect(mutationState.update).toHaveBeenCalledTimes(1)
    })

    mutationState.updateError = makeApiError(
      API_ERROR_CODES.categoryMoveBudgetLimitExceeded,
      409,
      {
        conflicts: [{ yearMonth: '2026-12' }, { yearMonth: '2027-01' }],
      }
    )
    rerender(<CategoryFormSheet state={sheetState} onOpenChange={vi.fn()} />)

    expect(
      within(dialog).getByText('Movimentação excede o limite do orçamento')
    ).toBeInTheDocument()
    expect(within(dialog).getByText(/12\/2026, 01\/2027/)).toBeInTheDocument()
    expect(
      within(dialog).queryByText(/technical message/i)
    ).not.toBeInTheDocument()
    expect(
      within(dialog).getByRole('combobox', { name: 'Categoria pai' })
    ).toHaveTextContent('Transporte')
  })
})
