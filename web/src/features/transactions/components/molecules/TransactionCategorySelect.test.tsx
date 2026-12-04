import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  resolveCategoryColorOption,
  type Category,
  type CategoryTreeItem,
} from '@/features/categories'
import {
  CategorySelectLabel,
  TransactionCategorySelect,
} from './TransactionCategorySelect'

beforeAll(() => {
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = vi.fn()
  }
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

const createCategoryTree = (): CategoryTreeItem[] => [
  {
    ...createCategory({
      object: 'category.tree_item',
      id: 'root-food',
      name: 'alimentacao',
      displayName: 'Alimentação',
      colorToken: 'orange',
      iconKey: 'utensils',
    }),
    parentId: null,
    children: [
      createCategory({
        id: 'child-food-market',
        parentId: 'root-food',
        name: 'supermercado',
        displayName: 'Supermercado',
        colorToken: null,
        iconKey: null,
      }),
      createCategory({
        id: 'child-food-other',
        parentId: 'root-food',
        name: 'outros',
        displayName: 'Outros',
        colorToken: null,
        iconKey: null,
      }),
    ],
  },
  {
    ...createCategory({
      object: 'category.tree_item',
      id: 'root-transport',
      name: 'transporte',
      displayName: 'Transporte',
      colorToken: 'blue',
      iconKey: 'car',
    }),
    parentId: null,
    children: [
      createCategory({
        id: 'child-transport-other',
        parentId: 'root-transport',
        name: 'outros',
        displayName: 'Outros',
        colorToken: null,
        iconKey: null,
      }),
    ],
  },
  {
    ...createCategory({
      object: 'category.tree_item',
      id: 'root-health',
      name: 'saude',
      displayName: 'Saúde',
      colorToken: 'emerald',
      iconKey: 'heart-pulse',
    }),
    parentId: null,
    children: [],
  },
]

describe('TransactionCategorySelect', () => {
  it('busca pelo nome do pai exibindo o pai e suas subcategorias e permite seleção por clique', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()

    render(
      <TransactionCategorySelect
        categories={createCategoryTree()}
        value=""
        onValueChange={onValueChange}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'Alimentação'
    )

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(3)
    expect(options[0]).toHaveTextContent('Alimentação')
    expect(options[1]).toHaveTextContent('Supermercado')
    expect(options[2]).toHaveTextContent('Outros')

    await user.click(options[1])

    expect(onValueChange).toHaveBeenCalledWith('child-food-market')
  })

  it('busca pelo nome da subcategoria e suporta busca sem acento pelo nome canônico', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()

    render(
      <TransactionCategorySelect
        categories={createCategoryTree()}
        value=""
        onValueChange={onValueChange}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    const searchInput = screen.getByPlaceholderText('Buscar categoria...')

    await user.type(searchInput, 'Supermercado')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.getByRole('option')).toHaveTextContent('Supermercado')

    await user.clear(searchInput)
    await user.type(searchInput, 'saude')

    const accentFreeOptions = screen.getAllByRole('option')
    expect(accentFreeOptions).toHaveLength(1)
    expect(accentFreeOptions[0]).toHaveTextContent('Saúde')

    await user.click(accentFreeOptions[0])
    expect(onValueChange).toHaveBeenCalledWith('root-health')
  })

  it('desambigua subcategorias homônimas sob pais diferentes (Alimentação > Outros vs Transporte > Outros)', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()

    render(
      <TransactionCategorySelect
        categories={createCategoryTree()}
        value=""
        onValueChange={onValueChange}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.type(screen.getByPlaceholderText('Buscar categoria...'), 'Outros')

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(within(options[0]).getByText('Alimentação')).toBeInTheDocument()
    expect(within(options[1]).getByText('Transporte')).toBeInTheDocument()

    await user.click(options[1])
    expect(onValueChange).toHaveBeenCalledWith('child-transport-other')
  })

  it('aplica herança visual do pai no gatilho selecionado e no CategorySelectLabel', () => {
    const tree = createCategoryTree()
    const foodParent = tree[0]
    const marketChild = foodParent.children[0]
    const expectedColor = resolveCategoryColorOption(
      marketChild,
      foodParent,
      'EXPENSE'
    ).hex

    const { container } = render(
      <div>
        <TransactionCategorySelect
          categories={tree}
          value="child-food-market"
          onValueChange={vi.fn()}
        />
        <CategorySelectLabel category={marketChild} parent={foodParent} />
      </div>
    )

    const combobox = screen.getByRole('combobox', { name: 'Categoria' })
    expect(combobox).toHaveTextContent('Alimentação › Supermercado')

    const badges = container.querySelectorAll('span[style*="background-color"]')
    expect(badges.length).toBeGreaterThanOrEqual(2)
    for (const badge of badges) {
      expect(badge).toHaveStyle({ backgroundColor: expectedColor })
    }
    expect(
      screen.getAllByTitle('Alimentação › Supermercado')
    ).toHaveLength(2)
  })

  it('permite seleção via teclado com setas e Enter', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()

    render(
      <TransactionCategorySelect
        categories={createCategoryTree()}
        value=""
        onValueChange={onValueChange}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'alimentacao'
    )
    await user.keyboard('{ArrowDown}{Enter}')

    expect(onValueChange).toHaveBeenCalledWith('child-food-market')
  })
})
