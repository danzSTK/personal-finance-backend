import type { PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { yearMonthToString } from '@/features/budgets'
import type { Transaction } from '@/features/transactions/types/transaction.types'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import { getCurrentYearMonth } from '@/shared/utils/dateOnly'
import { DashboardPage } from './DashboardPage'

const mockDashboardBudgetsWidget = vi.fn()
const mockUseAccountSummary = vi.fn()
const mockUseTransactions = vi.fn()
const mockUsePendingTransactionRange = vi.fn()

vi.mock('./AuthAppShell', () => ({
  AuthAppShell: ({ children }: PropsWithChildren) => <div>{children}</div>,
}))

vi.mock('@/features/accounts/api/queries', () => ({
  useAccountSummary: () => mockUseAccountSummary(),
}))

vi.mock('@/features/transactions/api/queries', () => ({
  useTransactions: (params: unknown) => mockUseTransactions(params),
  usePendingTransactionRange: (type: 'EXPENSE' | 'INCOME') =>
    mockUsePendingTransactionRange(type),
}))

vi.mock('@/features/budgets', async () => {
  const actual =
    await vi.importActual<typeof import('@/features/budgets')>(
      '@/features/budgets'
    )

  return {
    ...actual,
    DashboardBudgetsWidget: (props: {
      yearMonth: string
      budgetsRoute?: string
    }) => {
      mockDashboardBudgetsWidget(props)
      return (
        <div
          data-testid="dashboard-budgets-widget"
          data-year-month={props.yearMonth}
          data-budgets-route={props.budgetsRoute ?? ''}
        >
          Widget de orçamentos ({props.yearMonth})
        </div>
      )
    },
  }
})

const renderDashboard = (initialEntry = '/dashboard') => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })

    mockUseAccountSummary.mockReturnValue({
      data: { currentCents: 250000 },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })

    mockUseTransactions.mockReturnValue({
      data: {
        data: [],
        meta: { total: 0, page: 1, limit: 5, totalPages: 1 },
        summary: {
          object: 'transaction_summary.type',
          effectiveCents: 100000,
          pendingCents: 0,
        },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })

    mockUsePendingTransactionRange.mockReturnValue({
      response: {
        data: [],
        meta: { total: 0, page: 1, limit: 1, totalPages: 1 },
        summary: {
          object: 'transaction_summary.type',
          effectiveCents: 0,
          pendingCents: 0,
        },
      },
      oldestTransaction: null,
      furthestTransaction: null,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('renderiza o DashboardBudgetsWidget sincronizado com o mês atual por padrão', () => {
    const expectedYearMonth = yearMonthToString(getCurrentYearMonth())
    renderDashboard('/dashboard')

    const widget = screen.getByTestId('dashboard-budgets-widget')
    expect(widget).toBeInTheDocument()
    expect(widget).toHaveAttribute('data-year-month', expectedYearMonth)
    expect(widget).toHaveAttribute('data-budgets-route', '/budgets')
    expect(screen.getByText('Últimas transações')).toBeInTheDocument()
  })

  it('sincroniza o DashboardBudgetsWidget com o parâmetro ?period e ao navegar entre meses', async () => {
    const user = userEvent.setup()
    renderDashboard('/dashboard?period=2026-10')

    const widget = screen.getByTestId('dashboard-budgets-widget')
    expect(widget).toHaveAttribute('data-year-month', '2026-10')

    await user.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect(widget).toHaveAttribute('data-year-month', '2026-11')

    await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect(widget).toHaveAttribute('data-year-month', '2026-10')
  })

  it('oculta todos os valores monetários ao clicar no botão de olho e preserva sinais nas últimas transações', async () => {
    const user = userEvent.setup()
    const sampleTransactions: Transaction[] = [
      {
        id: 'tx-income',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: 'cat-1',
        type: 'INCOME',
        status: 'EFFECTIVE',
        amountCents: 150000,
        date: '2026-10-10',
        effectiveAt: '2026-10-10T12:00:00.000Z',
        description: 'Salário',
        direction: null,
        createdAt: '2026-10-10T12:00:00.000Z',
        updatedAt: '2026-10-10T12:00:00.000Z',
      },
      {
        id: 'tx-adj-inc',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: '',
        type: 'ADJUSTMENT',
        status: 'EFFECTIVE',
        amountCents: 4500,
        date: '2026-10-09',
        effectiveAt: '2026-10-09T12:00:00.000Z',
        description: 'Ajuste positivo',
        direction: 'INCREASE',
        createdAt: '2026-10-09T12:00:00.000Z',
        updatedAt: '2026-10-09T12:00:00.000Z',
      },
      {
        id: 'tx-adj-dec',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: '',
        type: 'ADJUSTMENT',
        status: 'EFFECTIVE',
        amountCents: 3200,
        date: '2026-10-08',
        effectiveAt: '2026-10-08T12:00:00.000Z',
        description: 'Ajuste negativo',
        direction: 'DECREASE',
        createdAt: '2026-10-08T12:00:00.000Z',
        updatedAt: '2026-10-08T12:00:00.000Z',
      },
      {
        id: 'tx-expense',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: 'cat-2',
        type: 'EXPENSE',
        status: 'EFFECTIVE',
        amountCents: 8900,
        date: '2026-10-07',
        effectiveAt: '2026-10-07T12:00:00.000Z',
        description: 'Mercado',
        direction: null,
        createdAt: '2026-10-07T12:00:00.000Z',
        updatedAt: '2026-10-07T12:00:00.000Z',
      },
    ]

    mockUseTransactions.mockImplementation((params?: { limit?: number }) => ({
      data: {
        data: params?.limit === 5 ? sampleTransactions : [],
        meta: {
          total: params?.limit === 5 ? sampleTransactions.length : 0,
          page: 1,
          limit: params?.limit ?? 5,
          totalPages: 1,
        },
        summary: {
          object: 'transaction_summary.type',
          effectiveCents: 100000,
          pendingCents: 0,
        },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }))

    mockUsePendingTransactionRange.mockImplementation(
      (type: 'EXPENSE' | 'INCOME') => ({
        response: {
          data: [],
          meta: { total: 2, page: 1, limit: 1, totalPages: 1 },
          summary: {
            object: 'transaction_summary.type',
            effectiveCents: 0,
            pendingCents: type === 'EXPENSE' ? 42000 : 75000,
          },
        },
        oldestTransaction: null,
        furthestTransaction: null,
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
      })
    )

    renderDashboard('/dashboard?period=2026-10')

    expect(screen.getAllByText('R$ 2.500,00').length).toBeGreaterThan(0)
    expect(screen.getByText('+ R$ 1.500,00')).toBeInTheDocument()
    expect(screen.getByText('− R$ 32,00')).toBeInTheDocument()

    const toggleButtons = screen.getAllByRole('button', {
      name: 'Ocultar valores monetários',
    })
    expect(toggleButtons).toHaveLength(2)
    expect(toggleButtons[1].nextElementSibling).toHaveTextContent('R$ 2.500,00')

    await user.click(toggleButtons[0])

    expect(useMoneyPrivacyStore.getState().isHidden).toBe(true)
    expect(screen.queryByText(/2\.500,00/)).not.toBeInTheDocument()
    expect(screen.queryByText(/1\.500,00/)).not.toBeInTheDocument()
    expect(screen.queryByText(/45,00/)).not.toBeInTheDocument()
    expect(screen.queryByText(/32,00/)).not.toBeInTheDocument()
    expect(screen.queryByText(/89,00/)).not.toBeInTheDocument()
    expect(screen.queryByText(/420,00/)).not.toBeInTheDocument()
    expect(screen.queryByText(/750,00/)).not.toBeInTheDocument()

    expect(screen.getAllByText('R$ ****').length).toBeGreaterThanOrEqual(4)
    expect(screen.getAllByText('+ R$ ****').length).toBeGreaterThanOrEqual(4)
    expect(screen.getAllByText('- R$ ****').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('− R$ ****')).toBeInTheDocument()

    const showButtons = screen.getAllByRole('button', {
      name: 'Mostrar valores monetários',
    })
    expect(showButtons).toHaveLength(2)
    await user.click(showButtons[1])

    expect(useMoneyPrivacyStore.getState().isHidden).toBe(false)
    expect(screen.getAllByText('R$ 2.500,00').length).toBeGreaterThan(0)
  })

  it('no modo "balances", oculta saldos e KPIs mas mantém Últimas transações e estados de carregamento visíveis', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })

    mockUseAccountSummary.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })

    mockUseTransactions.mockImplementation((params?: { limit?: number }) => ({
      data: {
        data:
          params?.limit === 5
            ? [
                {
                  id: 'tx-1',
                  accountId: 'acc-1',
                  destinationAccountId: null,
                  categoryId: 'cat-1',
                  type: 'INCOME',
                  status: 'EFFECTIVE',
                  amountCents: 150000,
                  date: '2026-10-10',
                  effectiveAt: '2026-10-10T12:00:00.000Z',
                  description: 'Salário',
                  direction: null,
                  createdAt: '2026-10-10T12:00:00.000Z',
                  updatedAt: '2026-10-10T12:00:00.000Z',
                } satisfies Transaction,
              ]
            : [],
        meta: {
          total: params?.limit === 5 ? 1 : 0,
          page: 1,
          limit: params?.limit ?? 5,
          totalPages: 1,
        },
        summary: {
          object: 'transaction_summary.type',
          effectiveCents: 100000,
          pendingCents: 0,
        },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }))

    renderDashboard('/dashboard?period=2026-10')

    expect(screen.getAllByText('Carregando').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText(/1\.000,00/)).not.toBeInTheDocument()
    expect(screen.getAllByText('+ R$ ****').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('- R$ ****').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('+ R$ 1.500,00')).toBeInTheDocument()
  })
})
