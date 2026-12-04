import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Category } from '../../types/category.types'
import type { CategoryManagementTreeItem } from '../../utils/category.utils'
import { CategoriesTable } from './CategoriesTable'

const ROOT_FOOD_ID = '11111111-1111-4111-8111-111111111111'
const CHILD_MARKET_ID = '33333333-3333-4333-8333-333333333333'
const CHILD_DELIVERY_ID = '44444444-4444-4444-8444-444444444444'
const ROOT_ARCHIVED_ID = '55555555-5555-4555-8555-555555555555'
const CHILD_ARCHIVED_ID = '66666666-6666-4666-8666-666666666666'

const createCategory = (overrides: Partial<Category> = {}): Category => ({
  object: 'category.item',
  id: ROOT_FOOD_ID,
  parentId: null,
  name: 'alimentacao',
  displayName: 'Alimentação',
  description: 'Gastos do dia a dia',
  type: 'EXPENSE',
  colorToken: 'blue',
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

const createManagementTree = (): CategoryManagementTreeItem[] => [
  {
    ...createCategory({
      object: 'category.tree_item',
      id: ROOT_FOOD_ID,
      name: 'alimentacao',
      displayName: 'Alimentação',
      colorToken: 'blue',
      iconKey: 'utensils',
    }),
    parentId: null,
    isContextOnlyActiveParent: false,
    children: [
      createCategory({
        id: CHILD_MARKET_ID,
        parentId: ROOT_FOOD_ID,
        name: 'supermercado',
        displayName: 'Supermercado',
        description: 'Compras do mês',
        colorToken: null,
        iconKey: null,
      }),
      createCategory({
        id: CHILD_DELIVERY_ID,
        parentId: ROOT_FOOD_ID,
        name: 'delivery',
        displayName: 'Delivery',
        description: null,
        colorToken: 'red',
        iconKey: 'car',
      }),
    ],
  },
]

const createHandlers = () => ({
  onToggleExpand: vi.fn(),
  onCreateSubcategory: vi.fn(),
  onPromote: vi.fn(),
  onEdit: vi.fn(),
  onArchive: vi.fn(),
  onUnarchive: vi.fn(),
  onDelete: vi.fn(),
})

describe('CategoriesTable', () => {
  it('inicia recolhida por padrão exibindo contagem de subcategorias e expande por clique e teclado', async () => {
    const user = userEvent.setup()
    const handlers = createHandlers()
    const categories = createManagementTree()

    render(
      <CategoriesTable
        categories={categories}
        expandedIds={new Set()}
        isMutating={false}
        {...handlers}
      />
    )

    const desktopTable = screen.getByRole('table')
    expect(within(desktopTable).getByText('Alimentação')).toBeInTheDocument()
    expect(within(desktopTable).getByText('2 subcategorias')).toBeInTheDocument()
    expect(
      within(desktopTable).queryByText('Supermercado')
    ).not.toBeInTheDocument()

    const expandButton = within(desktopTable).getByRole('button', {
      name: 'Expandir subcategorias de Alimentação',
    })
    expect(expandButton).toHaveAttribute('aria-expanded', 'false')
    expect(expandButton).toHaveAttribute(
      'aria-controls',
      `category-children-${ROOT_FOOD_ID}`
    )

    await user.click(expandButton)
    expect(handlers.onToggleExpand).toHaveBeenCalledWith(ROOT_FOOD_ID)

    expandButton.focus()
    await user.keyboard('{Enter}')
    expect(handlers.onToggleExpand).toHaveBeenCalledTimes(2)
  })

  it('renderiza subcategorias expandidas com herança visual do pai e aciona + Subcategoria', async () => {
    const user = userEvent.setup()
    const handlers = createHandlers()
    const categories = createManagementTree()

    render(
      <CategoriesTable
        categories={categories}
        expandedIds={new Set([ROOT_FOOD_ID])}
        isMutating={false}
        {...handlers}
      />
    )

    const desktopTable = screen.getByRole('table')
    const collapseButton = within(desktopTable).getByRole('button', {
      name: 'Recolher subcategorias de Alimentação',
    })
    expect(collapseButton).toHaveAttribute('aria-expanded', 'true')

    const marketCell = within(desktopTable)
      .getByText('Supermercado')
      .closest('tr')!
    expect(marketCell).toHaveAttribute(
      'id',
      `category-children-${ROOT_FOOD_ID}`
    )
    const inheritedBadge = marketCell.querySelector('span[style]')
    expect(inheritedBadge).toHaveStyle({ backgroundColor: '#3B82F6' })

    const deliveryRow = within(desktopTable)
      .getByText('Delivery')
      .closest('tr')!
    const customBadge = deliveryRow.querySelector('span[style]')
    expect(customBadge).toHaveStyle({ backgroundColor: '#EF4444' })

    await user.click(
      within(desktopTable).getByRole('button', {
        name: 'Adicionar subcategoria em Alimentação',
      })
    )
    expect(handlers.onCreateSubcategory).toHaveBeenCalledWith(categories[0])

    await user.click(
      within(desktopTable).getByRole('button', {
        name: 'Nova subcategoria em Alimentação',
      })
    )
    expect(handlers.onCreateSubcategory).toHaveBeenCalledTimes(2)
  })

  it('bloqueia preventivamente arquivar pai com subcategorias ativas e executa Tornar principal na filha', async () => {
    const user = userEvent.setup()
    const handlers = createHandlers()
    const categories = createManagementTree()

    render(
      <CategoriesTable
        categories={categories}
        expandedIds={new Set([ROOT_FOOD_ID])}
        isMutating={false}
        {...handlers}
      />
    )

    const desktopTable = screen.getByRole('table')
    await user.click(
      within(desktopTable).getByRole('button', {
        name: 'Abrir ações de Alimentação',
      })
    )

    const archiveItem = screen.getByRole('menuitem', { name: /Arquivar/i })
    expect(archiveItem).toHaveAttribute('aria-disabled', 'true')
    expect(
      screen.getByText('Arquive ou mova as subcategorias ativas primeiro')
    ).toBeInTheDocument()

    await user.keyboard('{Escape}')

    await user.click(
      within(desktopTable).getByRole('button', {
        name: 'Abrir ações de Supermercado',
      })
    )
    const promoteItem = screen.getByRole('menuitem', {
      name: 'Tornar principal',
    })
    await user.click(promoteItem)

    expect(handlers.onPromote).toHaveBeenCalledWith(categories[0].children[0])
  })

  it('bloqueia preventivamente restaurar subcategoria quando categoria pai está arquivada', async () => {
    const user = userEvent.setup()
    const handlers = createHandlers()
    const archivedTree: CategoryManagementTreeItem[] = [
      {
        ...createCategory({
          object: 'category.tree_item',
          id: ROOT_ARCHIVED_ID,
          name: 'lazer',
          displayName: 'Lazer',
          isArchived: true,
          archivedAt: '2026-02-01T00:00:00.000Z',
        }),
        parentId: null,
        isContextOnlyActiveParent: false,
        children: [
          createCategory({
            id: CHILD_ARCHIVED_ID,
            parentId: ROOT_ARCHIVED_ID,
            name: 'cinema',
            displayName: 'Cinema',
            isArchived: true,
            archivedAt: '2026-02-01T00:00:00.000Z',
          }),
        ],
      },
    ]

    render(
      <CategoriesTable
        categories={archivedTree}
        expandedIds={new Set([ROOT_ARCHIVED_ID])}
        isMutating={false}
        {...handlers}
      />
    )

    const desktopTable = screen.getByRole('table')
    await user.click(
      within(desktopTable).getByRole('button', {
        name: 'Abrir ações de Cinema',
      })
    )

    const restoreItem = screen.getByRole('menuitem', { name: /Restaurar/i })
    expect(restoreItem).toHaveAttribute('aria-disabled', 'true')
    expect(
      screen.getByText('Restaure a categoria principal primeiro')
    ).toBeInTheDocument()
  })

  it('sinaliza raiz ativa de contexto na visão arquivadas e omite botão + Subcategoria', () => {
    const handlers = createHandlers()
    const contextParentTree: CategoryManagementTreeItem[] = [
      {
        ...createCategory({
          object: 'category.tree_item',
          id: ROOT_FOOD_ID,
          displayName: 'Alimentação',
          isArchived: false,
        }),
        parentId: null,
        isContextOnlyActiveParent: true,
        children: [
          createCategory({
            id: CHILD_ARCHIVED_ID,
            parentId: ROOT_FOOD_ID,
            displayName: 'Restaurante antigo',
            isArchived: true,
            archivedAt: '2026-02-01T00:00:00.000Z',
          }),
        ],
      },
    ]

    render(
      <CategoriesTable
        categories={contextParentTree}
        expandedIds={new Set([ROOT_FOOD_ID])}
        isMutating={false}
        {...handlers}
      />
    )

    const desktopTable = screen.getByRole('table')
    expect(
      within(desktopTable).getByText(
        'Categoria principal ativa exibindo subcategorias arquivadas'
      )
    ).toBeInTheDocument()
    expect(
      within(desktopTable).queryByRole('button', {
        name: /Subcategoria em Alimentação/i,
      })
    ).not.toBeInTheDocument()
  })
})
