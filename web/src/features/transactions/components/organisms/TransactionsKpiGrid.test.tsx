import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import {
  MASKED_MONEY_ARIA_LABEL,
  MASKED_MONEY_VALUE,
} from '@/shared/utils/moneyPrivacy.utils'
import type { TransactionListResponse } from '../../types/transaction.types'
import { TransactionsKpiGrid } from './TransactionsKpiGrid'

const overviewResponse: TransactionListResponse = {
  object: 'transaction.list',
  data: [],
  meta: {
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
  summary: {
    object: 'transaction_summary.overview',
    balance: {
      pendingDeltaCents: 100000,
      expectedBalanceCents: 150000,
      effectiveDeltaCents: 50000,
    },
    income: {
      totalCents: 200000,
      pendingCents: 50000,
      effectiveCents: 150000,
    },
    expense: {
      totalCents: 80000,
      pendingCents: 20000,
      effectiveCents: 60000,
    },
  },
}

const typeExpenseResponse: TransactionListResponse = {
  object: 'transaction.list',
  data: [],
  meta: {
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
  summary: {
    object: 'transaction_summary.type',
    pendingCents: 25000,
    effectiveCents: 75000,
    totalCents: 100000,
  },
}

describe('TransactionsKpiGrid', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('renderiza os 4 cards da visão geral em trilha horizontal limitada sem w-max', () => {
    const { container } = render(
      <TransactionsKpiGrid
        response={overviewResponse}
        view="ALL"
        currentBalanceCents={500000}
      />
    )

    expect(screen.getByText('Saldo atual')).toBeInTheDocument()
    expect(screen.getByText('Receitas')).toBeInTheDocument()
    expect(screen.getByText('Despesas')).toBeInTheDocument()
    expect(screen.getByText('Balanço mensal')).toBeInTheDocument()

    const track = screen.getByTestId('transactions-kpi-track')
    expect(track).toHaveClass('flex', 'w-full', 'min-w-0', 'max-w-full', 'overflow-x-auto')
    expect(track).not.toHaveClass('grid-cols-2')
    expect(container.querySelector('.w-max')).toBeNull()
  })

  it.each([
    ['EXPENSE', 'Despesas pendentes', 'Despesas pagas', 'Total'],
    ['INCOME', 'Receitas pendentes', 'Receitas recebidas', 'Total'],
    [
      'TRANSFER',
      'Transferências pendentes',
      'Transferências efetivadas',
      'Total movimentado',
    ],
    [
      'ADJUSTMENT',
      'Ajustes pendentes',
      'Ajustes efetivados',
      'Total ajustado',
    ],
  ] as const)(
    'renderiza os 3 cards do resumo de %s em trilha horizontal limitada',
    (view, pendingLabel, effectiveLabel, totalLabel) => {
      const { container } = render(
        <TransactionsKpiGrid response={typeExpenseResponse} view={view} />
      )

      expect(screen.getByText(pendingLabel)).toBeInTheDocument()
      expect(screen.getByText(effectiveLabel)).toBeInTheDocument()
      expect(screen.getByText(totalLabel)).toBeInTheDocument()

      const track = screen.getByTestId('transactions-kpi-track')
      expect(track).toHaveClass(
        'flex',
        'w-full',
        'min-w-0',
        'max-w-full',
        'overflow-x-auto'
      )
      expect(track).not.toHaveClass('grid-cols-2')
      expect(container.querySelector('.w-max')).toBeNull()
    }
  )

  it.each(['all', 'balances'] as const)(
    'mascara todos os KPIs agregados com scope="balance" no modo %s mantendo textos de loading/fallback visíveis',
    (privacyLevel) => {
      useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel })

      const { rerender } = render(
        <TransactionsKpiGrid
          response={overviewResponse}
          view="ALL"
          currentBalanceCents={500000}
        />
      )

      const maskedValues = screen.getAllByLabelText(MASKED_MONEY_ARIA_LABEL)
      expect(maskedValues).toHaveLength(4)
      for (const el of maskedValues) {
        expect(el).toHaveTextContent(MASKED_MONEY_VALUE)
        expect(el).toHaveAttribute('data-money-masked', 'true')
        expect(el.textContent).not.toMatch(/\d/)
      }

      rerender(
        <TransactionsKpiGrid
          response={overviewResponse}
          view="ALL"
          isCurrentBalanceLoading
        />
      )
      expect(screen.getByText('Carregando')).toBeInTheDocument()
      expect(screen.getAllByLabelText(MASKED_MONEY_ARIA_LABEL)).toHaveLength(3)

      rerender(
        <TransactionsKpiGrid response={typeExpenseResponse} view="EXPENSE" />
      )
      expect(screen.getAllByLabelText(MASKED_MONEY_ARIA_LABEL)).toHaveLength(3)
    }
  )
})
