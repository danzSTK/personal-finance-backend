import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import type { FiscalNoteListUrlState } from '../../utils/fiscalNoteListUrl.utils'
import { FiscalNotesActiveFiltersBar } from './FiscalNotesActiveFiltersBar'

const BASE_STATE: FiscalNoteListUrlState = {
  search: '',
  issuedFrom: null,
  issuedTo: null,
  minAmountCents: 1000,
  maxAmountCents: 5000,
  issuerCnpj: null,
  sourceUf: null,
  sort: 'issuedAt:desc',
  page: 1,
  limit: 20,
}

describe('FiscalNotesActiveFiltersBar', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('masks amount range chips when privacyLevel is all', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })

    const { container, rerender } = render(
      <FiscalNotesActiveFiltersBar
        state={BASE_STATE}
        onRemovePeriod={vi.fn()}
        onRemoveAmountRange={vi.fn()}
        onRemoveCnpj={vi.fn()}
        onRemoveUf={vi.fn()}
        onClearAll={vi.fn()}
      />
    )

    expect(screen.getByText('Valor: R$ **** – R$ ****')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/10,00|50,00/)

    rerender(
      <FiscalNotesActiveFiltersBar
        state={{ ...BASE_STATE, maxAmountCents: null }}
        onRemovePeriod={vi.fn()}
        onRemoveAmountRange={vi.fn()}
        onRemoveCnpj={vi.fn()}
        onRemoveUf={vi.fn()}
        onClearAll={vi.fn()}
      />
    )
    expect(screen.getByText('Valor: A partir de R$ ****')).toBeInTheDocument()

    rerender(
      <FiscalNotesActiveFiltersBar
        state={{ ...BASE_STATE, minAmountCents: null }}
        onRemovePeriod={vi.fn()}
        onRemoveAmountRange={vi.fn()}
        onRemoveCnpj={vi.fn()}
        onRemoveUf={vi.fn()}
        onClearAll={vi.fn()}
      />
    )
    expect(screen.getByText('Valor: Até R$ ****')).toBeInTheDocument()
  })

  it('keeps amount range chip visible as scope="detail" when privacyLevel is balances', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })

    render(
      <FiscalNotesActiveFiltersBar
        state={BASE_STATE}
        onRemovePeriod={vi.fn()}
        onRemoveAmountRange={vi.fn()}
        onRemoveCnpj={vi.fn()}
        onRemoveUf={vi.fn()}
        onClearAll={vi.fn()}
      />
    )

    expect(
      screen.getByText(/Valor: R\$\s*10,00 – R\$\s*50,00/)
    ).toBeInTheDocument()
    expect(screen.queryByText(/R\$ \*\*\*\*/)).not.toBeInTheDocument()
  })
})
