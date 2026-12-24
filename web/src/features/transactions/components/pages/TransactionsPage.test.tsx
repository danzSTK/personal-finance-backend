import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ListTransactionsParams,
  Transaction,
  TransactionListResponse,
} from '../../types/transaction.types'
import { TransactionsPage } from './TransactionsPage'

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

const createTransaction = (
  overrides: Partial<Transaction> = {}
): Transaction => ({
  id: 'tx-1',
  accountId: 'acc-1',
  destinationAccountId: null,
  categoryId: 'cat-1',
  type: 'EXPENSE',
  status: 'EFFECTIVE',
  amountCents: 12000,
  date: '2026-03-10',
  effectiveAt: '2026-03-10T12:00:00.000Z',
  description: 'Mercado do bairro',
  direction: null,
  attachmentsCount: 0,
  createdAt: '2026-03-10T12:00:00.000Z',
  updatedAt: '2026-03-10T12:00:00.000Z',
  ...overrides,
})

const createListResponse = (
  data: Transaction[],
  meta: Partial<TransactionListResponse['meta']> = {}
): TransactionListResponse => ({
  object: 'transaction.list',
  data,
  meta: {
    total: data.length,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
    ...meta,
  },
  summary: {
    object: 'transaction_summary.overview',
    income: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
    expense: { pendingCents: 0, effectiveCents: 12000, totalCents: 12000 },
    balance: {
      pendingDeltaCents: 0,
      effectiveDeltaCents: -12000,
      expectedBalanceCents: -12000,
    },
  },
})

type ListHandler = (
  params: ListTransactionsParams
) => TransactionListResponse | Promise<TransactionListResponse>

interface MockApiOptions {
  list?: ListHandler
  detail?: (id: string) => Transaction | Promise<Transaction>
}

const mockApi = ({
  list = () => createListResponse([createTransaction()]),
  detail = () => createTransaction(),
}: MockApiOptions = {}) => {
  apiMock.get.mockImplementation(
    async (url: string, config?: { params?: ListTransactionsParams }) => {
      if (url === '/transactions') {
        return { data: await list(config?.params as ListTransactionsParams) }
      }
      if (url === '/accounts') return { data: [] }
      if (url === '/accounts/summary') return { data: { currentCents: 0 } }
      if (url === '/categories') {
        return { data: { object: 'category.list', data: [], meta: {} } }
      }
      if (url.startsWith('/transactions/')) {
        const id = url.split('/')[2] ?? ''
        if (url.endsWith('/attachments')) return { data: [] }
        return { data: await detail(id) }
      }
      return { data: [] }
    }
  )
}

const listCalls = (): ListTransactionsParams[] =>
  apiMock.get.mock.calls
    .filter(([url]) => url === '/transactions')
    .map(([, config]) => config.params as ListTransactionsParams)

const lastListCall = () => listCalls().at(-1)

const detailCalls = () =>
  apiMock.get.mock.calls.filter(
    ([url]) => url === '/transactions/tx-1' || url === '/transactions/bad-id'
  )

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.search}</div>
}

const currentSearch = () =>
  new URLSearchParams(screen.getByTestId('location').textContent ?? '')

const renderPage = (initialEntry: string) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <TransactionsPage />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

const openSearch = async (user: UserEvent) => {
  const [desktopButton] = await screen.findAllByRole('button', {
    name: /^Pesquisa(r| ativa)/,
  })
  await user.click(desktopButton!)
}

describe('TransactionsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockApi()
  })

  describe('busca no servidor', () => {
    it('envia a busca à API, volta à página 1 e combina com o status', async () => {
      const user = userEvent.setup()
      renderPage('/transactions?page=2&status=PENDING')

      await screen.findAllByText('Mercado do bairro')
      expect(lastListCall()).toMatchObject({ page: 2, status: 'PENDING' })

      await openSearch(user)
      await user.keyboard('mercado')

      await waitFor(() => {
        expect(lastListCall()).toMatchObject({
          page: 1,
          status: 'PENDING',
          search: 'mercado',
        })
      })
      expect(currentSearch().get('q')).toBe('mercado')
      expect(currentSearch().get('status')).toBe('PENDING')
      expect(currentSearch().has('page')).toBe(false)
    })

    it('volta à página 1 ao limpar a busca', async () => {
      const user = userEvent.setup()
      renderPage('/transactions?q=mercado&page=3')

      await screen.findAllByText('Mercado do bairro')
      expect(lastListCall()).toMatchObject({ page: 3, search: 'mercado' })

      await openSearch(user)
      await user.click(
        (await screen.findAllByRole('button', { name: 'Limpar pesquisa' })).at(-1)!
      )

      await waitFor(() => {
        const call = lastListCall()
        expect(call?.page).toBe(1)
        expect(call).not.toHaveProperty('search')
      })
      expect(currentSearch().has('q')).toBe(false)
    })

    it('não filtra localmente: lista, paginação e KPIs vêm da resposta', async () => {
      mockApi({
        list: () =>
          createListResponse(
            [
              createTransaction({ id: 'tx-1', description: 'Mercado do bairro' }),
              createTransaction({ id: 'tx-2', description: 'Aluguel' }),
            ],
            { total: 41, totalPages: 3, hasNextPage: true }
          ),
      })

      renderPage('/transactions?q=mercado')

      expect(await screen.findAllByText('Aluguel')).not.toHaveLength(0)
      expect(screen.getAllByText('Mercado do bairro')).not.toHaveLength(0)
      expect(screen.getByText('Página 1 de 3')).toBeInTheDocument()
    })

    it('omite a busca em branco da requisição', async () => {
      renderPage('/transactions?q=%20%20%20')

      await screen.findAllByText('Mercado do bairro')

      expect(listCalls().length).toBeGreaterThan(0)
      listCalls().forEach((params) => {
        expect(params).not.toHaveProperty('search')
      })
    })

    it('limita a 120 caracteres o q vindo de uma URL manual', async () => {
      const user = userEvent.setup()
      renderPage(`/transactions?q=${'a'.repeat(200)}`)

      await screen.findAllByText('Mercado do bairro')
      expect(lastListCall()?.search).toBe('a'.repeat(120))

      await openSearch(user)
      const inputs = await screen.findAllByPlaceholderText('Buscar transação')
      expect((inputs[0] as HTMLInputElement).value).toHaveLength(120)
    })

    it('limita a 120 caracteres o texto digitado na busca', async () => {
      const user = userEvent.setup()
      renderPage('/transactions')

      await screen.findAllByText('Mercado do bairro')
      await openSearch(user)
      await user.paste('b'.repeat(150))

      await waitFor(() => {
        expect(lastListCall()?.search).toBe('b'.repeat(120))
      })
      const inputs = await screen.findAllByPlaceholderText('Buscar transação')
      expect((inputs[0] as HTMLInputElement).value).toHaveLength(120)
    })

    it('mantém a lista anterior e o foco enquanto a nova busca carrega', async () => {
      const user = userEvent.setup()
      let resolveSearch: (value: TransactionListResponse) => void = () => {}
      mockApi({
        list: (params) =>
          params.search === 'x'
            ? new Promise<TransactionListResponse>((resolve) => {
                resolveSearch = resolve
              })
            : createListResponse([createTransaction()]),
      })

      renderPage('/transactions')
      await screen.findAllByText('Mercado do bairro')

      await openSearch(user)
      const input = (await screen.findAllByPlaceholderText('Buscar transação'))[1]!
      await user.keyboard('x')

      await waitFor(() => expect(lastListCall()?.search).toBe('x'))

      expect(screen.getAllByText('Mercado do bairro')).not.toHaveLength(0)
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(input).toBeInTheDocument()
      expect(input).toHaveFocus()

      resolveSearch(
        createListResponse([createTransaction({ description: 'Xícara' })])
      )
      expect(await screen.findAllByText('Xícara')).not.toHaveLength(0)
      expect(input).toBeInTheDocument()
      expect(input).toHaveFocus()
    })

    it('não mostra linhas nem KPIs antigos ao trocar o mês', async () => {
      const user = userEvent.setup()
      mockApi({
        list: (params) =>
          params.dateFrom === '2026-04-01'
            ? new Promise<TransactionListResponse>(() => {})
            : createListResponse([createTransaction()]),
      })

      renderPage('/transactions?period=2026-03')
      await screen.findAllByText('Mercado do bairro')
      expect(screen.getByText('Despesas')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Próximo mês' }))

      await waitFor(() => expect(lastListCall()?.dateFrom).toBe('2026-04-01'))
      expect(screen.queryByText('Mercado do bairro')).not.toBeInTheDocument()
      expect(screen.queryByText('Despesas')).not.toBeInTheDocument()
    })

    it('oferece limpar filtros quando a busca não tem resultado', async () => {
      const user = userEvent.setup()
      mockApi({
        list: (params) =>
          params.search
            ? createListResponse([], { total: 0, totalPages: 0 })
            : createListResponse([createTransaction()]),
      })

      renderPage('/transactions?q=inexistente')

      expect(
        await screen.findByText('Nenhuma transação encontrada')
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))

      await screen.findAllByText('Mercado do bairro')
      expect(lastListCall()).not.toHaveProperty('search')
      expect(currentSearch().has('q')).toBe(false)
    })
  })

  describe('deep link ?openTransaction', () => {
    it('remove o parâmetro quando a transação é do mês exibido, preservando filtros', async () => {
      renderPage(
        '/transactions?period=2026-03&status=PENDING&openTransaction=tx-1'
      )

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
      await waitFor(() => {
        expect(currentSearch().has('openTransaction')).toBe(false)
      })
      expect(currentSearch().get('period')).toBe('2026-03')
      expect(currentSearch().get('status')).toBe('PENDING')
      expect(detailCalls()).toHaveLength(1)
    })

    it('remove o parâmetro e troca o mês quando a transação é de outro mês', async () => {
      mockApi({ detail: () => createTransaction({ date: '2026-02-10' }) })

      renderPage(
        '/transactions?period=2026-03&status=PENDING&page=2&openTransaction=tx-1'
      )

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
      await waitFor(() => {
        expect(currentSearch().get('period')).toBe('2026-02')
      })
      expect(currentSearch().has('openTransaction')).toBe(false)
      expect(currentSearch().get('status')).toBe('PENDING')
      expect(currentSearch().has('page')).toBe(false)
      expect(detailCalls()).toHaveLength(1)
    })

    it('remove o parâmetro quando a busca da transação falha', async () => {
      mockApi({
        detail: () => {
          throw new Error('not found')
        },
      })

      renderPage(
        '/transactions?period=2026-03&status=PENDING&openTransaction=bad-id'
      )

      await waitFor(() => {
        expect(currentSearch().has('openTransaction')).toBe(false)
      })
      expect(currentSearch().get('period')).toBe('2026-03')
      expect(currentSearch().get('status')).toBe('PENDING')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(detailCalls()).toHaveLength(1)
    })
  })
})
