import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Category,
  CategoryListResponse,
  CategoryTreeItem,
} from '../../types/category.types'
import { CategoriesPage } from './CategoriesPage'

const ROOT_FOOD_ID = '11111111-1111-4111-8111-111111111111'
const CHILD_MARKET_ID = '33333333-3333-4333-8333-333333333333'
const CHILD_ARCHIVED_ID = '44444444-4444-4444-8444-444444444444'
const CHILD_CREATED_ID = '55555555-5555-4555-8555-555555555555'

const apiMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/features/auth/api/auth.api', () => ({
  api: apiMock,
}))

vi.mock('@/features/auth/components/templates/AuthAppShell', () => ({
  AuthAppShell: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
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

const createListResponse = (data: CategoryTreeItem[]): CategoryListResponse => ({
  object: 'category.list',
  data,
  meta: {
    total: data.length,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
})

const renderPage = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/categories']}>
        <CategoriesPage />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('CategoriesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('auto-expande categorias pai quando há busca ativa com subcategorias correspondentes', async () => {
    const user = userEvent.setup()
    const foodTree: CategoryTreeItem[] = [
      {
        ...createCategory({
          object: 'category.tree_item',
          id: ROOT_FOOD_ID,
          displayName: 'Alimentação',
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
        ],
      },
    ]

    apiMock.get.mockImplementation((url: string) => {
      if (url === '/categories/metadata') {
        return Promise.resolve({ data: { icons: [], colors: [] } })
      }
      return Promise.resolve({ data: createListResponse(foodTree) })
    })

    renderPage()

    const table = await screen.findByRole('table')
    expect(within(table).getByText('Alimentação')).toBeInTheDocument()
    expect(within(table).queryByText('Supermercado')).not.toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Pesquisar categorias' })
    )
    await user.type(
      screen.getByPlaceholderText('Buscar categoria'),
      'Supermercado'
    )

    await waitFor(() => {
      const updatedTable = screen.getByRole('table')
      expect(within(updatedTable).getByText('Supermercado')).toBeInTheDocument()
    })
  })

  it('exibe raiz ativa hospedando subcategoria arquivada na visão Arquivadas e permite restaurar a filha', async () => {
    const user = userEvent.setup()
    const activeTree: CategoryTreeItem[] = [
      {
        ...createCategory({
          object: 'category.tree_item',
          id: ROOT_FOOD_ID,
          displayName: 'Alimentação',
          isArchived: false,
        }),
        parentId: null,
        children: [],
      },
    ]
    const archivedTree: CategoryTreeItem[] = [
      {
        ...createCategory({
          object: 'category.tree_item',
          id: ROOT_FOOD_ID,
          displayName: 'Alimentação',
          isArchived: false,
        }),
        parentId: null,
        children: [
          createCategory({
            id: CHILD_ARCHIVED_ID,
            parentId: ROOT_FOOD_ID,
            name: 'restaurante-antigo',
            displayName: 'Restaurante antigo',
            isArchived: true,
            archivedAt: '2026-02-01T00:00:00.000Z',
          }),
        ],
      },
    ]

    apiMock.get.mockImplementation(
      (url: string, config?: { params?: { includeArchived?: boolean } }) => {
        if (url === '/categories/metadata') {
          return Promise.resolve({ data: { icons: [], colors: [] } })
        }
        return Promise.resolve({
          data: createListResponse(
            config?.params?.includeArchived ? archivedTree : activeTree
          ),
        })
      }
    )
    apiMock.patch.mockResolvedValue({ data: {} })

    renderPage()

    await screen.findByRole('table')

    await user.click(
      screen.getByRole('button', { name: 'Mais opções de categorias' })
    )
    await user.click(
      screen.getByRole('menuitemcheckbox', { name: /Ver arquivadas/i })
    )

    const table = await screen.findByRole('table')
    await waitFor(() => {
      expect(
        within(table).getByText('Restaurante antigo')
      ).toBeInTheDocument()
    })
    expect(
      within(table).getByText(
        'Categoria principal ativa exibindo subcategorias arquivadas'
      )
    ).toBeInTheDocument()

    await user.click(
      within(table).getByRole('button', {
        name: 'Abrir ações de Restaurante antigo',
      })
    )
    await user.click(screen.getByRole('menuitem', { name: 'Restaurar' }))

    await waitFor(() => {
      expect(apiMock.patch).toHaveBeenCalledWith(
        `/categories/${CHILD_ARCHIVED_ID}/unarchive`
      )
    })
  })

  it('auto-expande a categoria pai logo após criar uma subcategoria', async () => {
    const user = userEvent.setup()
    let hasCreated = false

    apiMock.get.mockImplementation((url: string) => {
      if (url === '/categories/metadata') {
        return Promise.resolve({ data: { icons: [], colors: [] } })
      }
      const tree: CategoryTreeItem[] = [
        {
          ...createCategory({
            object: 'category.tree_item',
            id: ROOT_FOOD_ID,
            displayName: 'Alimentação',
          }),
          parentId: null,
          children: hasCreated
            ? [
                createCategory({
                  id: CHILD_CREATED_ID,
                  parentId: ROOT_FOOD_ID,
                  name: 'hortifruti',
                  displayName: 'Hortifruti',
                  colorToken: null,
                  iconKey: null,
                }),
              ]
            : [],
        },
      ]
      return Promise.resolve({ data: createListResponse(tree) })
    })

    apiMock.post.mockImplementation((_url: string, dto: Partial<Category>) => {
      hasCreated = true
      return Promise.resolve({
        data: createCategory({
          id: CHILD_CREATED_ID,
          parentId: dto.parentId ?? ROOT_FOOD_ID,
          name: 'hortifruti',
          displayName: dto.displayName ?? 'Hortifruti',
          colorToken: null,
          iconKey: null,
        }),
      })
    })

    renderPage()

    const table = await screen.findByRole('table')
    await user.click(
      within(table).getByRole('button', {
        name: 'Adicionar subcategoria em Alimentação',
      })
    )

    const dialog = screen.getByRole('dialog')
    await user.type(
      within(dialog).getByPlaceholderText(/Supermercado/i),
      'Hortifruti'
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar subcategoria' })
    )

    await waitFor(() => {
      expect(within(table).getByText('Hortifruti')).toBeInTheDocument()
    })
    expect(
      within(table).getByRole('button', {
        name: 'Recolher subcategorias de Alimentação',
      })
    ).toHaveAttribute('aria-expanded', 'true')
  })

  it('executa Tornar principal enviando PATCH /categories/:id com parentId null', async () => {
    const user = userEvent.setup()
    const foodTree: CategoryTreeItem[] = [
      {
        ...createCategory({
          object: 'category.tree_item',
          id: ROOT_FOOD_ID,
          displayName: 'Alimentação',
        }),
        parentId: null,
        children: [
          createCategory({
            id: CHILD_MARKET_ID,
            parentId: ROOT_FOOD_ID,
            name: 'supermercado',
            displayName: 'Supermercado',
          }),
        ],
      },
    ]

    apiMock.get.mockImplementation((url: string) => {
      if (url === '/categories/metadata') {
        return Promise.resolve({ data: { icons: [], colors: [] } })
      }
      return Promise.resolve({ data: createListResponse(foodTree) })
    })
    apiMock.patch.mockResolvedValue({
      data: createCategory({
        id: CHILD_MARKET_ID,
        parentId: null,
        name: 'supermercado',
        displayName: 'Supermercado',
      }),
    })

    renderPage()

    const table = await screen.findByRole('table')
    await user.click(
      within(table).getByRole('button', {
        name: 'Expandir subcategorias de Alimentação',
      })
    )

    await user.click(
      within(table).getByRole('button', {
        name: 'Abrir ações de Supermercado',
      })
    )
    await user.click(
      screen.getByRole('menuitem', { name: 'Tornar principal' })
    )

    await waitFor(() => {
      expect(apiMock.patch).toHaveBeenCalledWith(
        `/categories/${CHILD_MARKET_ID}`,
        { parentId: null }
      )
    })
  })
})
