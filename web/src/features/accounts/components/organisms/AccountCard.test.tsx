import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import {
  MASKED_MONEY_ARIA_LABEL,
  MASKED_MONEY_VALUE,
} from '@/shared/utils/moneyPrivacy.utils'
import type { Account } from '../../types/account.types'
import { AccountCard } from './AccountCard'

const queryState = vi.hoisted(() => ({
  enabledValues: [] as boolean[],
  params: [] as unknown[],
}))

vi.mock('@/features/transactions/api/queries', () => ({
  useTransactions: (params: unknown, options: { enabled?: boolean } = {}) => {
    queryState.params.push(params)
    queryState.enabledValues.push(options.enabled ?? true)

    return {
      data: {
        object: 'transaction.list',
        data: [],
        meta: {
          total: 0,
          page: 1,
          limit: 1,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        summary: {
          object: 'transaction_summary.overview',
          income: {
            pendingCents: 0,
            effectiveCents: 30000,
            totalCents: 30000,
          },
          expense: {
            pendingCents: 0,
            effectiveCents: 15000,
            totalCents: 15000,
          },
          balance: {
            pendingDeltaCents: 0,
            effectiveDeltaCents: 15000,
            expectedBalanceCents: 15000,
          },
        },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
  },
}))

vi.mock('@/shared/hooks/use-mobile', () => ({ useIsMobile: () => true }))

const account: Account = {
  object: 'account.item',
  id: 'account-id',
  name: 'Conta principal',
  type: 'BANK',
  initialBalanceCents: 100050,
  templateId: null,
  template: null,
  color: 'purple',
  icon: 'bank',
  includeInTotal: true,
  isArchived: false,
  isDefault: true,
  balance: { currentCents: 115050, projectedCents: 120000 },
  createdAt: '2026-07-01T12:00:00.000Z',
  updatedAt: '2026-07-01T12:00:00.000Z',
}

describe('AccountCard details', () => {
  beforeAll(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserverMock {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
  })

  afterAll(() => vi.unstubAllGlobals())

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
    queryState.enabledValues = []
    queryState.params = []
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('habilita o resumo somente ao abrir e navega pelo indicador do período', async () => {
    const user = userEvent.setup()
    const onViewPeriodTransactions = vi.fn()

    render(
      <AccountCard
        account={account}
        isMutating={false}
        selectedPeriod={{ year: 2026, month: 7 }}
        projectedBalanceLabel="Saldo no fim do período"
        onEdit={vi.fn()}
        onAdjustBalance={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onSetDefault={vi.fn()}
        onViewTransactions={vi.fn()}
        onViewPeriodTransactions={onViewPeriodTransactions}
      />
    )

    expect(queryState.enabledValues.at(-1)).toBe(false)

    const card = screen
      .getByText('Conta principal', { selector: 'h3' })
      .closest('article')
    expect(card).not.toBeNull()
    await user.click(card as HTMLElement)

    await waitFor(() => expect(queryState.enabledValues.at(-1)).toBe(true))
    expect(queryState.params.at(-1)).toMatchObject({
      accountId: 'account-id',
      status: 'EFFECTIVE',
      dateFrom: '2026-07-01',
      dateTo: '2026-07-31',
      limit: 1,
    })
    expect(screen.getByText('R$ 300,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 150,00')).toBeInTheDocument()

    const incomeButton = screen.getByRole('button', {
      name: 'Ver receitas efetivadas de julho de 2026',
    })
    await user.hover(incomeButton)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Total de receitas efetivadas em julho de 2026.'
    )

    await user.click(incomeButton)
    expect(onViewPeriodTransactions).toHaveBeenCalledWith('INCOME')
  })

  it('habilita a ação geral de ver transações', async () => {
    const user = userEvent.setup()
    const onViewTransactions = vi.fn()

    render(
      <AccountCard
        account={account}
        isMutating={false}
        selectedPeriod={{ year: 2026, month: 7 }}
        projectedBalanceLabel="Saldo no fim do período"
        onEdit={vi.fn()}
        onAdjustBalance={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onSetDefault={vi.fn()}
        onViewTransactions={onViewTransactions}
        onViewPeriodTransactions={vi.fn()}
      />
    )

    await user.click(
      screen.getByRole('button', { name: 'Abrir ações de Conta principal' })
    )
    await user.click(screen.getByRole('button', { name: 'Ver transações' }))

    expect(onViewTransactions).toHaveBeenCalledOnce()
  })

  it('habilita Reajustar saldo no menu e no detalhe para conta ativa e fecha o detalhe ao acionar', async () => {
    const user = userEvent.setup()
    const onAdjustBalance = vi.fn()

    render(
      <AccountCard
        account={account}
        isMutating={false}
        selectedPeriod={{ year: 2026, month: 7 }}
        projectedBalanceLabel="Saldo no fim do período"
        onEdit={vi.fn()}
        onAdjustBalance={onAdjustBalance}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onSetDefault={vi.fn()}
        onViewTransactions={vi.fn()}
        onViewPeriodTransactions={vi.fn()}
      />
    )

    await user.click(
      screen.getByRole('button', { name: 'Abrir ações de Conta principal' })
    )
    expect(screen.queryByText('Planejado')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reajustar saldo' }))
    expect(onAdjustBalance).toHaveBeenCalledTimes(1)

    const card = screen
      .getByText('Conta principal', { selector: 'h3' })
      .closest('article')
    await user.click(card as HTMLElement)

    const detailsButton = await screen.findByRole('button', {
      name: 'Reajustar saldo',
    })
    expect(detailsButton).toBeEnabled()
    await user.click(detailsButton)

    expect(onAdjustBalance).toHaveBeenCalledTimes(2)
  })

  it('oculta Reajustar saldo no menu e desabilita com aviso no detalhe quando a conta está arquivada', async () => {
    const user = userEvent.setup()
    const archivedAccount: Account = {
      ...account,
      isDefault: false,
      isArchived: true,
    }

    render(
      <AccountCard
        account={archivedAccount}
        isMutating={false}
        selectedPeriod={{ year: 2026, month: 7 }}
        projectedBalanceLabel="Saldo no fim do período"
        onEdit={vi.fn()}
        onAdjustBalance={vi.fn()}
        onArchive={vi.fn()}
        onUnarchive={vi.fn()}
        onSetDefault={vi.fn()}
        onViewTransactions={vi.fn()}
        onViewPeriodTransactions={vi.fn()}
      />
    )

    await user.click(
      screen.getByRole('button', { name: 'Abrir ações de Conta principal' })
    )
    expect(
      screen.queryByRole('button', { name: 'Reajustar saldo' })
    ).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    const card = screen
      .getByText('Conta principal', { selector: 'h3' })
      .closest('article')
    await user.click(card as HTMLElement)

    const detailsButton = await screen.findByRole('button', {
      name: 'Reajustar saldo',
    })
    expect(detailsButton).toBeDisabled()
    expect(
      screen.getByText('Restaure a conta para reajustar o saldo.')
    ).toBeInTheDocument()
  })

  it.each(['all', 'balances'] as const)(
    'mascara saldos do card e valores do painel de detalhes com scope="balance" no modo %s',
    async (privacyLevel) => {
      const user = userEvent.setup()
      useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel })

      render(
        <AccountCard
          account={account}
          isMutating={false}
          selectedPeriod={{ year: 2026, month: 7 }}
          projectedBalanceLabel="Saldo no fim do período"
          onEdit={vi.fn()}
          onAdjustBalance={vi.fn()}
          onArchive={vi.fn()}
          onUnarchive={vi.fn()}
          onSetDefault={vi.fn()}
          onViewTransactions={vi.fn()}
          onViewPeriodTransactions={vi.fn()}
        />
      )

      const maskedOnCard = screen.getAllByLabelText(MASKED_MONEY_ARIA_LABEL)
      expect(maskedOnCard).toHaveLength(2)
      for (const el of maskedOnCard) {
        expect(el).toHaveTextContent(MASKED_MONEY_VALUE)
        expect(el).toHaveAttribute('data-money-masked', 'true')
      }
      expect(screen.queryByText('R$ 1.150,50')).not.toBeInTheDocument()
      expect(screen.queryByText('R$ 1.200,00')).not.toBeInTheDocument()

      const card = screen
        .getByText('Conta principal', { selector: 'h3' })
        .closest('article')
      await user.click(card as HTMLElement)

      await waitFor(() => expect(queryState.enabledValues.at(-1)).toBe(true))
      expect(screen.queryByText('R$ 1.000,50')).not.toBeInTheDocument()
      expect(screen.queryByText('R$ 300,00')).not.toBeInTheDocument()
      expect(screen.queryByText('R$ 150,00')).not.toBeInTheDocument()
      expect(screen.getAllByLabelText(MASKED_MONEY_ARIA_LABEL)).toHaveLength(7)
    }
  )
})
