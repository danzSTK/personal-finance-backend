import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import { FiscalNotesKpiGrid } from './FiscalNotesKpiGrid'

const SUMMARY = {
  object: 'fiscal_note.summary_totals' as const,
  totalNotes: 12,
  totalGrossAmountCents: 45900,
  totalDiscountAmountCents: 5000,
  totalPayableAmountCents: 40900,
  totalTaxAmountCents: 6120,
}

describe('FiscalNotesKpiGrid', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('displays monetary KPIs and note count when visible', () => {
    render(<FiscalNotesKpiGrid summary={SUMMARY} />)

    expect(screen.getByText('R$ 409,00')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('R$ 50,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 61,20')).toBeInTheDocument()
  })

  it('masks monetary KPIs as scope="balance" in balances mode while keeping note count visible', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })

    const { container } = render(<FiscalNotesKpiGrid summary={SUMMARY} />)

    expect(screen.getAllByText('R$ ****')).toHaveLength(3)
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/409,00|50,00|61,20/)
  })

  it('masks monetary KPIs in all mode while keeping note count visible', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })

    const { container } = render(<FiscalNotesKpiGrid summary={SUMMARY} />)

    expect(screen.getAllByText('R$ ****')).toHaveLength(3)
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/409,00|50,00|61,20/)
  })
})
