import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Category, CategoryTreeItem } from '../../types/category.types'
import { CategoryCombobox } from './CategoryCombobox'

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

const createSampleTree = (): CategoryTreeItem[] => [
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

describe('CategoryCombobox', () => {
  it('exibe Pai › Subcategoria no gatilho quando uma subcategoria está selecionada', () => {
    render(
      <CategoryCombobox
        categories={createSampleTree()}
        value="child-food-market"
        onValueChange={vi.fn()}
        ariaLabel="Categoria da transação"
      />
    )

    const combobox = screen.getByRole('combobox', {
      name: 'Categoria da transação',
    })
    expect(combobox).toHaveTextContent('Alimentação › Supermercado')
  })

  it('busca pelo nome do pai exibindo pai e filhas e permite seleção por clique', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()

    render(
      <CategoryCombobox
        categories={createSampleTree()}
        value={null}
        onValueChange={onValueChange}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))

    const searchInput = screen.getByPlaceholderText('Buscar categoria...')
    await user.type(searchInput, 'alimentacao')

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(3)
    expect(options[0]).toHaveTextContent('Alimentação')
    expect(options[1]).toHaveTextContent('Supermercado')
    expect(options[2]).toHaveTextContent('Outros')

    await user.click(options[1])

    expect(onValueChange).toHaveBeenCalledWith('child-food-market')
  })

  it('suporta busca sem acento pelo nome canônico', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()

    render(
      <CategoryCombobox
        categories={createSampleTree()}
        value={null}
        onValueChange={onValueChange}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'saude'
    )

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent('Saúde')

    await user.click(options[0])
    expect(onValueChange).toHaveBeenCalledWith('root-health')
  })

  it('desambigua subcategorias com o mesmo nome sob pais diferentes sem colisão', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()

    render(
      <CategoryCombobox
        categories={createSampleTree()}
        value={null}
        onValueChange={onValueChange}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'Outros'
    )

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(within(options[0]).getByText('Alimentação')).toBeInTheDocument()
    expect(within(options[1]).getByText('Transporte')).toBeInTheDocument()

    await user.click(options[1])

    expect(onValueChange).toHaveBeenCalledWith('child-transport-other')
  })

  it('permite seleção via teclado com setas e Enter', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()

    render(
      <CategoryCombobox
        categories={createSampleTree()}
        value={null}
        onValueChange={onValueChange}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'Supermercado'
    )

    await user.keyboard('{Enter}')

    expect(onValueChange).toHaveBeenCalledWith('child-food-market')
  })

  it('oculta subcategorias no modo rootsOnly e suporta allOption e excludeCategoryId', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()

    render(
      <CategoryCombobox
        categories={createSampleTree()}
        value={null}
        onValueChange={onValueChange}
        rootsOnly
        excludeCategoryId="root-health"
        allOption={{
          value: '__none__',
          label: 'Nenhuma (Categoria principal)',
        }}
      />
    )

    const combobox = screen.getByRole('combobox', { name: 'Categoria' })
    expect(combobox).toHaveTextContent('Nenhuma (Categoria principal)')

    await user.click(combobox)

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(3)
    expect(options[0]).toHaveTextContent('Nenhuma (Categoria principal)')
    expect(options[1]).toHaveTextContent('Alimentação')
    expect(options[2]).toHaveTextContent('Transporte')
    expect(screen.queryByText('Supermercado')).not.toBeInTheDocument()
    expect(screen.queryByText('Saúde')).not.toBeInTheDocument()

    await user.click(options[2])
    expect(onValueChange).toHaveBeenCalledWith('root-transport')
  })

  it('destaca o pai quando highlightParentId é informado e exibe estado vazio sem resultados', async () => {
    const user = userEvent.setup()

    render(
      <CategoryCombobox
        categories={createSampleTree()}
        value={null}
        onValueChange={vi.fn()}
        highlightParentId="root-food"
        emptyMessage="Nenhuma categoria encontrada."
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    expect(screen.getByText('Categoria principal')).toBeInTheDocument()

    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'termo-inexistente'
    )
    expect(
      screen.getByText('Nenhuma categoria encontrada.')
    ).toBeInTheDocument()
  })
})
