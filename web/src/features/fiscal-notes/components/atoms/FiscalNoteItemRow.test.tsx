import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import type { FiscalNotePreviewItem } from '../../types/fiscal-note.types'
import { FiscalNoteItemRow } from './FiscalNoteItemRow'

const SAMPLE_ITEM: FiscalNotePreviewItem = {
  position: 1,
  rawDescription: 'Café Torrado e Moído 500g',
  storeCode: '00412',
  unit: 'UN',
  quantity: 2,
  unitPrice: 12.95,
  totalPriceCents: 2590,
}

describe('FiscalNoteItemRow', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('masks unit price and total in all mode while keeping quantity, position, and store code visible', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })

    const { container } = render(<FiscalNoteItemRow item={SAMPLE_ITEM} />)

    expect(screen.getAllByText('R$ ****')).toHaveLength(2)
    expect(container.textContent).not.toMatch(/12,95|25,90/)
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getByText(/2 UN ×/)).toBeInTheDocument()
    expect(screen.getByText('Cód. 00412')).toBeInTheDocument()
  })

  it('keeps unit price and total visible as scope="detail" when privacyLevel is balances', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })

    render(<FiscalNoteItemRow item={SAMPLE_ITEM} />)

    expect(screen.queryByText('R$ ****')).not.toBeInTheDocument()
    expect(screen.getByText(/12,95/)).toBeInTheDocument()
    expect(screen.getByText(/25,90/)).toBeInTheDocument()
  })
})
