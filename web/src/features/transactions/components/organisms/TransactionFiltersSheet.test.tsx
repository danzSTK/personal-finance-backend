import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Category, CategoryTreeItem } from '@/features/categories'
import type { TransactionAdvancedFilters } from '../../types/transaction-ui.types'
import { TransactionFiltersSheet } from './TransactionFiltersSheet'

vi.mock('@/shared/hooks/use-mobile', () => ({
  useIsMobile: () => false,
}))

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

const categories: CategoryTreeItem[] = [
  {
    ...createCategory({
      object: 'category.tree_item',
      id: 'root-food',
      name: 'alimentacao',
      displayName: 'Alimentação',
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
        id: 'child-food-archived',
        parentId: 'root-food',
        name: 'arquivada',
        displayName: 'Arquivada',
        isArchived: true,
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
    children: [],
  },
]

const defaultFilters: TransactionAdvancedFilters = {
  accountId: null,
  categoryId: null,
  includeSubcategories: true,
  status: null,
  dateFrom: '2026-11-01',
  dateTo: '2026-11-30',
}

describe('TransactionFiltersSheet', () => {
  it('exibe toggle Incluir subcategorias marcado por padrão ao selecionar categoria pai e aplica false quando desmarcado', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    const onOpenChange = vi.fn()

    render(
      <TransactionFiltersSheet
        open
        view="EXPENSE"
        filters={defaultFilters}
        accounts={[]}
        categories={categories}
        onApply={onApply}
        onOpenChange={onOpenChange}
      />
    )

    expect(
      screen.queryByRole('switch', { name: /Incluir subcategorias/i })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.click(screen.getByRole('option', { name: 'Alimentação' }))

    const includeSwitch = screen.getByRole('switch', {
      name: /Incluir subcategorias/i,
    })
    expect(includeSwitch).toBeChecked()
    expect(
      screen.getByText(
        'Inclui lançamentos desta categoria e de todas as subcategorias dela.'
      )
    ).toBeInTheDocument()

    await user.click(includeSwitch)
    expect(includeSwitch).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Aplicar filtros' }))

    expect(onApply).toHaveBeenCalledWith({
      ...defaultFilters,
      categoryId: 'root-food',
      includeSubcategories: false,
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('oculta o toggle e normaliza includeSubcategories para true ao selecionar uma subcategoria', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()

    render(
      <TransactionFiltersSheet
        open
        view="EXPENSE"
        filters={{
          ...defaultFilters,
          categoryId: 'root-food',
          includeSubcategories: false,
        }}
        accounts={[]}
        categories={categories}
        onApply={onApply}
        onOpenChange={vi.fn()}
      />
    )

    expect(
      screen.getByRole('switch', { name: /Incluir subcategorias/i })
    ).not.toBeChecked()

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'Supermercado'
    )
    const option = screen.getByRole('option')
    expect(within(option).getByText('Alimentação')).toBeInTheDocument()
    await user.click(option)

    expect(
      screen.queryByRole('switch', { name: /Incluir subcategorias/i })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Aplicar filtros' }))

    expect(onApply).toHaveBeenCalledWith({
      ...defaultFilters,
      categoryId: 'child-food-market',
      includeSubcategories: true,
    })
  })

  it('oculta o toggle e reseta includeSubcategories para true ao voltar para Todas as categorias', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()

    render(
      <TransactionFiltersSheet
        open
        view="EXPENSE"
        filters={{
          ...defaultFilters,
          categoryId: 'root-food',
          includeSubcategories: false,
        }}
        accounts={[]}
        categories={categories}
        onApply={onApply}
        onOpenChange={vi.fn()}
      />
    )

    expect(
      screen.getByRole('switch', { name: /Incluir subcategorias/i })
    ).not.toBeChecked()

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.click(
      screen.getByRole('option', { name: 'Todas as categorias' })
    )

    expect(
      screen.queryByRole('switch', { name: /Incluir subcategorias/i })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Aplicar filtros' }))

    expect(onApply).toHaveBeenCalledWith({
      ...defaultFilters,
      categoryId: null,
      includeSubcategories: true,
    })
  })

  it('permite pesquisar no combobox e omite subcategorias arquivadas das opções', async () => {
    const user = userEvent.setup()

    render(
      <TransactionFiltersSheet
        open
        view="EXPENSE"
        filters={defaultFilters}
        accounts={[]}
        categories={categories}
        onApply={vi.fn()}
        onOpenChange={vi.fn()}
      />
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    expect(screen.queryByText('Arquivada')).not.toBeInTheDocument()

    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'transporte'
    )
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent('Transporte')
  })
})
