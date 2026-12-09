import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import { BudgetProgressBar } from './BudgetProgressBar'

const CURRENT_CALENDAR = {
  dayOfMonth: 15,
  daysInMonth: 30,
  timeElapsedRatio: 0.5,
}

describe('BudgetProgressBar', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('renders accessible progressbar ARIA attributes and dual effective/pending segments', () => {
    const { container } = render(
      <BudgetProgressBar
        categoryName="Alimentação"
        limitCents={50000}
        spentEffectiveCents={20000}
        committedPendingCents={10000}
        consumedRatio={0.6}
        status="ON_TRACK"
        periodType="CURRENT"
        calendar={CURRENT_CALENDAR}
      />
    )

    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '60')
    expect(bar).toHaveAttribute('aria-valuemin', '0')
    expect(bar).toHaveAttribute('aria-valuemax', '100')
    expect(bar.getAttribute('aria-label')).toContain('Alimentação')

    const effective = container.querySelector('[data-slot="effective-bar"]')
    const pending = container.querySelector('[data-slot="pending-bar"]')
    expect(effective).toHaveStyle({ width: '40%' })
    expect(pending).toHaveStyle({ width: '20%' })
    expect(screen.getByText(/pagos/i)).toBeInTheDocument()
    expect(screen.getByText(/pendentes/i)).toBeInTheDocument()
  })

  it('shows the vertical time marker in CURRENT and hides it in PAST and FUTURE', () => {
    const { container, rerender } = render(
      <BudgetProgressBar
        categoryName="Moradia"
        limitCents={100000}
        spentEffectiveCents={50000}
        committedPendingCents={0}
        consumedRatio={0.5}
        status="ON_TRACK"
        periodType="CURRENT"
        calendar={CURRENT_CALENDAR}
      />
    )

    const marker = container.querySelector('[data-slot="time-marker"]')
    expect(marker).toBeInTheDocument()
    expect(marker).toHaveStyle({ left: '50%' })
    expect(marker?.getAttribute('title')).toContain('Dia 15 de 30')

    rerender(
      <BudgetProgressBar
        categoryName="Moradia"
        limitCents={100000}
        spentEffectiveCents={50000}
        committedPendingCents={0}
        consumedRatio={0.5}
        status="ON_TRACK"
        periodType="PAST"
        calendar={CURRENT_CALENDAR}
      />
    )
    expect(
      container.querySelector('[data-slot="time-marker"]')
    ).not.toBeInTheDocument()

    rerender(
      <BudgetProgressBar
        categoryName="Moradia"
        limitCents={100000}
        spentEffectiveCents={50000}
        committedPendingCents={0}
        consumedRatio={0.5}
        status="ON_TRACK"
        periodType="FUTURE"
        calendar={CURRENT_CALENDAR}
      />
    )
    expect(
      container.querySelector('[data-slot="time-marker"]')
    ).not.toBeInTheDocument()
  })

  it('clamps visual widths to 100% on overflow while preserving real aria-valuenow', () => {
    const { container } = render(
      <BudgetProgressBar
        categoryName="Lazer"
        limitCents={40000}
        spentEffectiveCents={36000}
        committedPendingCents={16000}
        consumedRatio={1.3}
        status="EXCEEDED"
        periodType="CURRENT"
        calendar={CURRENT_CALENDAR}
      />
    )

    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '130')

    const effective = container.querySelector('[data-slot="effective-bar"]')
    const pending = container.querySelector('[data-slot="pending-bar"]')
    expect(effective).toHaveStyle({ width: '90%' })
    expect(pending).toHaveStyle({ width: '10%' })
  })

  it('clamps effective bar at 100% and pending bar at 0% when effective alone exceeds limit', () => {
    const { container } = render(
      <BudgetProgressBar
        categoryName="Lazer"
        limitCents={40000}
        spentEffectiveCents={50000}
        committedPendingCents={5000}
        consumedRatio={1.375}
        status="EXCEEDED"
        periodType="CURRENT"
        calendar={CURRENT_CALENDAR}
      />
    )

    const effective = container.querySelector('[data-slot="effective-bar"]')
    const pending = container.querySelector('[data-slot="pending-bar"]')
    expect(effective).toHaveStyle({ width: '100%' })
    expect(pending).toHaveStyle({ width: '0%' })
  })

  it('masks aria-label, title, and legend without leaking digits when privacyLevel is all', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })

    const { container } = render(
      <BudgetProgressBar
        categoryName="Alimentação"
        limitCents={50000}
        spentEffectiveCents={20000}
        committedPendingCents={10000}
        consumedRatio={0.6}
        status="ON_TRACK"
        periodType="CURRENT"
        calendar={CURRENT_CALENDAR}
      />
    )

    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '60')
    expect(bar.getAttribute('aria-label')).toContain('Alimentação')
    expect(bar.getAttribute('aria-label')).toContain('valor oculto')
    expect(bar.getAttribute('aria-label')).toContain('60% consumido')
    expect(bar.getAttribute('aria-label')).not.toMatch(/200,00|100,00|300,00|500,00/)

    expect(bar).toHaveAttribute('title', 'Valores pagos e pendentes ocultos')
    expect(bar.getAttribute('title')).not.toMatch(/200,00|100,00/)

    expect(container.textContent).not.toMatch(/200,00|100,00|300,00|500,00/)
    expect(screen.getAllByText('R$ ****')).toHaveLength(2)
    expect(screen.getByText(/pagos/i)).toBeInTheDocument()
    expect(screen.getByText(/pendentes/i)).toBeInTheDocument()
  })

  it('keeps BudgetProgressBar values visible in aria-label, title, and legend when privacyLevel is balances', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })

    render(
      <BudgetProgressBar
        categoryName="Alimentação"
        limitCents={50000}
        spentEffectiveCents={20000}
        committedPendingCents={10000}
        consumedRatio={0.6}
        status="ON_TRACK"
        periodType="CURRENT"
        calendar={CURRENT_CALENDAR}
      />
    )

    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-label')).toContain('300,00')
    expect(bar.getAttribute('aria-label')).toContain('500,00')
    expect(bar.getAttribute('title')).toContain('200,00')
    expect(bar.getAttribute('title')).toContain('100,00')
    expect(screen.getByText(/200,00/)).toBeInTheDocument()
    expect(screen.getByText(/100,00/)).toBeInTheDocument()
  })
})
