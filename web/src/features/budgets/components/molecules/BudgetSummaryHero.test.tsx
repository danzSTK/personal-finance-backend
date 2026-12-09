import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import { BudgetSummaryHero } from './BudgetSummaryHero'

const BASE_CALENDAR = {
  timezone: 'America/Sao_Paulo',
  referenceDate: '2026-12-08',
  daysInMonth: 31,
  dayOfMonth: 8,
  remainingDays: 23,
  timeElapsedRatio: 8 / 31,
}

describe('BudgetSummaryHero', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('renders CURRENT positive Safe-to-Spend with separated reserve and projected income', () => {
    render(
      <BudgetSummaryHero
        overview={{
          yearMonth: '2026-12',
          periodType: 'CURRENT',
          calendar: BASE_CALENDAR,
          summary: {
            object: 'budget.summary.current',
            operationalBalanceCents: 350000,
            reserveBalanceCents: 1200000,
            totalBudgetedCents: 200000,
            pendingExpensesCents: 45000,
            unspentBudgetsCents: 120000,
            committedTotalCents: 165000,
            safeToSpendCents: 185000,
            pendingIncomeCents: 250000,
            projectedSafeToSpendCents: 435000,
          },
        }}
      />
    )

    expect(screen.getByText('Livre para gastar hoje')).toBeInTheDocument()
    expect(screen.getByText(/1\.850,00/)).toHaveClass('text-state-income')
    expect(screen.queryByText('Déficit a cobrir')).not.toBeInTheDocument()
    expect(screen.getByText('Saldo operacional')).toBeInTheDocument()
    expect(screen.getByText(/3\.500,00/)).toBeInTheDocument()
    expect(screen.getByText('Contas pendentes')).toBeInTheDocument()
    expect(screen.getByText(/- R\$\s*450,00/)).toHaveClass('text-state-expense')
    expect(screen.getByText('Envelopes restantes')).toBeInTheDocument()
    expect(screen.getByText(/- R\$\s*1\.200,00/)).toHaveClass(
      'text-state-warning'
    )
    expect(screen.getByText('Comprometido total')).toBeInTheDocument()
    expect(screen.getByText(/- R\$\s*1\.650,00/)).toHaveClass(
      'text-state-warning'
    )
    expect(screen.getByText('Projetado c/ receitas')).toBeInTheDocument()
    expect(screen.getByText(/4\.350,00/)).toBeInTheDocument()
    expect(
      screen.getByText(/\+ R\$\s*2\.500,00/).parentElement
    ).toHaveTextContent(/\+ .*2\.500,00 pendentes/)
    expect(screen.getByText('Reserva (Investimentos)')).toBeInTheDocument()
    expect(screen.queryByText('Fora do saldo livre')).not.toBeInTheDocument()
    expect(
      screen.queryByText('Despesas pendentes no mês')
    ).not.toBeInTheDocument()
    expect(screen.getByText(/12\.000,00/)).toBeInTheDocument()
  })

  it('renders CURRENT deficit badge and expense color when safeToSpendCents is negative', () => {
    render(
      <BudgetSummaryHero
        overview={{
          yearMonth: '2026-12',
          periodType: 'CURRENT',
          calendar: BASE_CALENDAR,
          summary: {
            object: 'budget.summary.current',
            operationalBalanceCents: 80000,
            reserveBalanceCents: 500000,
            totalBudgetedCents: 150000,
            pendingExpensesCents: 30000,
            unspentBudgetsCents: 90000,
            committedTotalCents: 120000,
            safeToSpendCents: -40000,
            pendingIncomeCents: 0,
            projectedSafeToSpendCents: -40000,
          },
        }}
      />
    )

    expect(screen.getByText('Déficit a cobrir')).toBeInTheDocument()
    const values = screen.getAllByText(/-R\$\s*400,00/)
    expect(values[0]).toHaveClass('text-state-expense')
  })

  it('renders PAST summary with net savings and all-within-limit badge', () => {
    render(
      <BudgetSummaryHero
        overview={{
          yearMonth: '2026-11',
          periodType: 'PAST',
          calendar: { ...BASE_CALENDAR, dayOfMonth: 30, remainingDays: 0 },
          summary: {
            object: 'budget.summary.past',
            totalBudgetedCents: 200000,
            totalSpentEffectiveCents: 170000,
            totalCommittedPendingCents: 0,
            totalConsumedCents: 170000,
            totalRemainingCents: 30000,
            totalExceededCents: 0,
            netVarianceCents: 30000,
            budgetsCount: 4,
            exceededBudgetsCount: 0,
          },
        }}
      />
    )

    expect(screen.getByText('Economia líquida')).toBeInTheDocument()
    expect(screen.getByText('Todos dentro do limite')).toBeInTheDocument()
    expect(screen.getByText(/\+R\$\s*300,00/)).toHaveClass('text-state-income')
    expect(screen.getByText('Total orçado')).toBeInTheDocument()
    expect(screen.queryByText('Pendentes no mês')).not.toBeInTheDocument()
  })

  it('renders PAST summary with net overrun, exceeded count, and pending strip when > 0', () => {
    render(
      <BudgetSummaryHero
        overview={{
          yearMonth: '2026-10',
          periodType: 'PAST',
          calendar: { ...BASE_CALENDAR, dayOfMonth: 31, remainingDays: 0 },
          summary: {
            object: 'budget.summary.past',
            totalBudgetedCents: 200000,
            totalSpentEffectiveCents: 210000,
            totalCommittedPendingCents: 15000,
            totalConsumedCents: 225000,
            totalRemainingCents: 0,
            totalExceededCents: 25000,
            netVarianceCents: -25000,
            budgetsCount: 5,
            exceededBudgetsCount: 2,
          },
        }}
      />
    )

    expect(screen.getByText('Estouro líquido')).toBeInTheDocument()
    expect(screen.getByText('2 de 5 estourados')).toBeInTheDocument()
    expect(screen.getByText(/-R\$\s*250,00/)).toHaveClass('text-state-expense')
    expect(screen.getByText('Pendentes no mês')).toBeInTheDocument()
  })

  it('renders FUTURE planning summary with planned balance and breakdown', () => {
    render(
      <BudgetSummaryHero
        overview={{
          yearMonth: '2027-01',
          periodType: 'FUTURE',
          calendar: { ...BASE_CALENDAR, dayOfMonth: 1, remainingDays: 31 },
          summary: {
            object: 'budget.summary.future',
            totalBudgetedCents: 180000,
            unspentBudgetsCents: 180000,
            pendingExpensesCents: 40000,
            plannedOutflowCents: 220000,
            pendingIncomeCents: 500000,
            plannedBalanceCents: 280000,
          },
        }}
      />
    )

    expect(screen.getByText('Saldo planejado')).toBeInTheDocument()
    expect(screen.getByText(/2\.800,00/)).toHaveClass('text-state-income')
    expect(screen.getByText('Receitas previstas')).toBeInTheDocument()
    expect(screen.getByText('Saída planejada')).toBeInTheDocument()
    expect(screen.getByText('Total orçado')).toBeInTheDocument()
    expect(screen.getByText('Despesas pendentes')).toBeInTheDocument()
  })

  it('masks all aggregated hero values as scope="balance" even when privacyLevel is balances', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })

    const { container, rerender } = render(
      <BudgetSummaryHero
        overview={{
          yearMonth: '2026-12',
          periodType: 'CURRENT',
          calendar: BASE_CALENDAR,
          summary: {
            object: 'budget.summary.current',
            operationalBalanceCents: 350000,
            reserveBalanceCents: 1200000,
            totalBudgetedCents: 200000,
            pendingExpensesCents: 45000,
            unspentBudgetsCents: 120000,
            committedTotalCents: 165000,
            safeToSpendCents: 185000,
            pendingIncomeCents: 250000,
            projectedSafeToSpendCents: 435000,
          },
        }}
      />
    )

    expect(container.textContent).not.toMatch(
      /1\.850,00|3\.500,00|450,00|1\.200,00|1\.650,00|2\.000,00|4\.350,00|2\.500,00|12\.000,00/
    )
    expect(screen.getAllByText('- R$ ****')).toHaveLength(3)
    expect(screen.getByText('+ R$ ****')).toBeInTheDocument()
    expect(screen.getByText('Dia 8 de 31 · 23 dias restantes no mês')).toBeInTheDocument()

    rerender(
      <BudgetSummaryHero
        overview={{
          yearMonth: '2026-11',
          periodType: 'PAST',
          calendar: { ...BASE_CALENDAR, dayOfMonth: 30, remainingDays: 0 },
          summary: {
            object: 'budget.summary.past',
            totalBudgetedCents: 200000,
            totalSpentEffectiveCents: 170000,
            totalCommittedPendingCents: 0,
            totalConsumedCents: 170000,
            totalRemainingCents: 30000,
            totalExceededCents: 0,
            netVarianceCents: 30000,
            budgetsCount: 4,
            exceededBudgetsCount: 0,
          },
        }}
      />
    )

    expect(screen.getByText('+R$ ****')).toHaveClass('text-state-income')
    expect(container.textContent).not.toMatch(/300,00|2\.000,00|1\.700,00/)
  })
})
