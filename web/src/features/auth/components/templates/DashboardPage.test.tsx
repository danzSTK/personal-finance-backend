import type { PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { yearMonthToString } from '@/features/budgets'
import { getCurrentYearMonth } from '@/shared/utils/dateOnly'
import { DashboardPage } from './DashboardPage'

const mockDashboardBudgetsWidget = vi.fn()

vi.mock('./AuthAppShell', () => ({
  AuthAppShell: ({ children }: PropsWithChildren) => <div>{children}</div>,
}))

vi.mock('@/features/accounts/api/queries', () => ({
  useAccountSummary: () => ({
    data: { currentCents: 250000 },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}))

vi.mock('@/features/transactions/api/queries', () => ({
  useTransactions: () => ({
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
  }),
  usePendingTransactionRange: () => ({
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
  }),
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
})
