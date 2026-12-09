import type { PropsWithChildren, ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import {
  MASKED_MONEY_ARIA_LABEL,
  MASKED_MONEY_VALUE,
} from '@/shared/utils/moneyPrivacy.utils'
import type { Account, AccountSummary } from '../../types/account.types'
import { AccountsPage } from './AccountsPage'

const queryState = vi.hoisted(() => ({
  accounts: [] as Account[],
  summary: undefined as AccountSummary | undefined,
  isSummaryLoading: false,
}))

vi.mock('@/features/auth/components/templates/AuthAppShell', () => ({
  AuthAppShell: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
}))

vi.mock('@/shared/hooks/use-mobile', () => ({
  useIsMobile: () => false,
}))

vi.mock('../../api/queries', () => ({
  useAccounts: () => ({
    data: queryState.accounts,
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useAccountSummary: () => ({
    data: queryState.summary,
    isLoading: queryState.isSummaryLoading,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useAccountTemplates: () => ({
    data: [],
    error: null,
    isError: false,
    isLoading: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}))

vi.mock('../../api/mutations', () => ({
  useCreateAccount: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
  }),
  useUpdateAccount: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
  }),
  useArchiveAccount: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
  }),
  useUnarchiveAccount: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
  }),
  useSetDefaultAccount: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
  }),
}))

const sampleAccount: Account = {
  object: 'account.item',
  id: 'acc-1',
  name: 'Conta principal',
  type: 'BANK',
  initialBalanceCents: 100000,
  templateId: null,
  template: null,
  color: 'blue',
  icon: 'landmark',
  includeInTotal: true,
  isArchived: false,
  isDefault: true,
  balance: { currentCents: 250000, projectedCents: 310000 },
  createdAt: '2026-10-01T12:00:00.000Z',
  updatedAt: '2026-10-01T12:00:00.000Z',
}

const sampleSummary: AccountSummary = {
  object: 'account.summary',
  currentCents: 250000,
  projectedCents: 310000,
  projectedUntil: '2026-12-31',
}

const renderPage = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  const Wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  )

  return render(<AccountsPage />, { wrapper: Wrapper })
}

describe('AccountsPage', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
    queryState.accounts = [sampleAccount]
    queryState.summary = sampleSummary
    queryState.isSummaryLoading = false
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('exibe saldos consolidados e dos cards normalmente quando privacidade está desativada', () => {
    renderPage()

    expect(screen.getAllByText('R$ 2.500,00')).toHaveLength(2)
    expect(screen.getAllByText('R$ 3.100,00')).toHaveLength(2)
    expect(
      screen.queryByLabelText(MASKED_MONEY_ARIA_LABEL)
    ).not.toBeInTheDocument()
  })

  it.each(['all', 'balances'] as const)(
    'mascara resumo consolidado e saldos dos cards com scope="balance" no modo %s mantendo estados de fallback visíveis',
    (privacyLevel) => {
      useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel })

      const { rerender } = renderPage()

      expect(screen.queryByText('R$ 2.500,00')).not.toBeInTheDocument()
      expect(screen.queryByText('R$ 3.100,00')).not.toBeInTheDocument()

      const maskedValues = screen.getAllByLabelText(MASKED_MONEY_ARIA_LABEL)
      expect(maskedValues).toHaveLength(4)
      for (const el of maskedValues) {
        expect(el).toHaveTextContent(MASKED_MONEY_VALUE)
        expect(el).toHaveAttribute('data-money-masked', 'true')
      }

      queryState.summary = undefined
      queryState.isSummaryLoading = true
      rerender(<AccountsPage />)
      expect(screen.getAllByText('Carregando')).toHaveLength(2)

      queryState.isSummaryLoading = false
      rerender(<AccountsPage />)
      expect(screen.getByText('Não carregado')).toBeInTheDocument()
      expect(screen.getByText('Não calculado')).toBeInTheDocument()
    }
  )
})
