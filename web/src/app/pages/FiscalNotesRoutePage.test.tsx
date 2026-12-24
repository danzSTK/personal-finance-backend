import { useState, type PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CategoryTreeItem } from '@/features/categories'
import type {
  FiscalNoteCategoryOption,
  FiscalNoteSelectFieldRenderer,
} from '@/features/fiscal-notes'
import { FiscalNotesRoutePage } from './FiscalNotesRoutePage'

beforeAll(() => {
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = vi.fn()
  }
})

const mockUseCategories = vi.fn()

vi.mock('@/features/auth/components/templates/AuthAppShell', () => ({
  AuthAppShell: ({ children }: PropsWithChildren) => <div>{children}</div>,
}))

vi.mock('@/features/accounts/api/queries', () => ({
  useAccounts: () => ({
    data: [
      {
        object: 'account.item',
        id: 'acc-1',
        name: 'Conta principal',
        type: 'BANK',
        initialBalanceCents: 100000,
        templateId: null,
        template: null,
        color: '#2563EB',
        icon: 'wallet',
        includeInTotal: true,
        isDefault: true,
        isArchived: false,
        balance: { currentCents: 100000 },
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T10:00:00.000Z',
      },
    ],
  }),
}))

vi.mock('@/features/categories', async () => {
  const actual = await vi.importActual<typeof import('@/features/categories')>(
    '@/features/categories'
  )
  return {
    ...actual,
    useCategories: (...args: unknown[]) => mockUseCategories(...args),
  }
})

vi.mock('@/features/fiscal-notes', () => ({
  FiscalNotesPage: ({
    onImportFiscalNote,
  }: {
    onImportFiscalNote: () => void
  }) => (
    <button type="button" onClick={onImportFiscalNote}>
      Importar NFC-e
    </button>
  ),
  FiscalNoteReaderSheet: ({
    open,
    categories = [],
    renderCategoryField,
  }: {
    open: boolean
    categories?: FiscalNoteCategoryOption[]
    renderCategoryField?: FiscalNoteSelectFieldRenderer
  }) => {
    const [selectedCategoryId, setSelectedCategoryId] = useState('')

    if (!open) {
      return null
    }

    const isAcceptedByFiscalNotes = categories.some(
      (option) => option.id === selectedCategoryId
    )

    return (
      <div data-testid="fiscal-note-reader-sheet">
        <ul data-testid="flattened-categories">
          {categories.map((category) => (
            <li key={category.id} data-category-id={category.id}>
              {category.displayName}
            </li>
          ))}
        </ul>
        {renderCategoryField?.({
          value: selectedCategoryId,
          onChange: setSelectedCategoryId,
          disabled: false,
          invalid: false,
        })}
        <span data-testid="selected-category-state">
          {selectedCategoryId
            ? `${selectedCategoryId}:${isAcceptedByFiscalNotes ? 'valid' : 'invalid'}`
            : 'empty'}
        </span>
      </div>
    )
  },
}))

const expenseCategoryTree: CategoryTreeItem[] = [
  {
    object: 'category.tree_item',
    id: 'root-food',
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
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    children: [
      {
        object: 'category.item',
        id: 'child-food-market',
        parentId: 'root-food',
        name: 'supermercado',
        displayName: 'Supermercado',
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
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T10:00:00.000Z',
      },
      {
        object: 'category.item',
        id: 'child-food-archived',
        parentId: 'root-food',
        name: 'arquivada',
        displayName: 'Arquivada',
        description: null,
        type: 'EXPENSE',
        colorToken: null,
        iconKey: null,
        isSystem: false,
        includeInReports: true,
        isArchived: true,
        archivedAt: '2026-10-12T10:00:00.000Z',
        sortOrder: 2,
        isEditable: true,
        isVisibleInManagement: true,
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-12T10:00:00.000Z',
      },
    ],
  },
]

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return ({ children }: PropsWithChildren) => (
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </MemoryRouter>
  )
}

describe('FiscalNotesRoutePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseCategories.mockReturnValue({
      data: {
        data: expenseCategoryTree,
      },
    })
  })

  it('achata subcategorias ativas de despesa para o FiscalNoteReaderSheet e permite selecioná-las pelo combobox hierárquico', async () => {
    const user = userEvent.setup()

    render(<FiscalNotesRoutePage />, { wrapper: createWrapper() })

    await user.click(screen.getByRole('button', { name: 'Importar NFC-e' }))

    const flattenedList = screen.getByTestId('flattened-categories')
    expect(within(flattenedList).getByText('Alimentação')).toBeInTheDocument()
    expect(
      within(flattenedList).getByText('Alimentação › Supermercado')
    ).toBeInTheDocument()
    expect(
      within(flattenedList).queryByText(/Arquivada/i)
    ).not.toBeInTheDocument()

    const categoryCombobox = screen.getByRole('combobox', { name: 'Categoria' })
    await user.click(categoryCombobox)
    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'Supermercado'
    )
    await user.click(screen.getByRole('option'))

    expect(categoryCombobox).toHaveTextContent('Alimentação › Supermercado')
    expect(screen.getByTestId('selected-category-state')).toHaveTextContent(
      'child-food-market:valid'
    )
  })
})
