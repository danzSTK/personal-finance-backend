import { MemoryRouter } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import type { BudgetCalendar, BudgetOverviewItem } from '../../types/budget.types'
import { BudgetItemCard } from './BudgetItemCard'

const BASE_CALENDAR: BudgetCalendar = {
  timezone: 'America/Sao_Paulo',
  referenceDate: '2026-12-15',
  daysInMonth: 31,
  dayOfMonth: 15,
  remainingDays: 16,
  timeElapsedRatio: 15 / 31,
}

const makeItem = (): BudgetOverviewItem => ({
  object: 'budget.item',
  id: 'budget-food',
  categoryId: 'cat-food',
  yearMonth: '2026-12',
  limitCents: 100000,
  spentEffectiveCents: 30000,
  committedPendingCents: 10000,
  consumedTotalCents: 40000,
  remainingCents: 60000,
  exceededCents: 0,
  consumedRatio: 0.4,
  status: 'ON_TRACK',
  dailyAllowanceCents: 3750,
  transactionCount: 4,
  averageTicketCents: 10000,
  subcategoriesAllocatedCents: 40000,
  subcategoriesUnallocatedCents: 60000,
  category: {
    id: 'cat-food',
    displayName: 'Alimentação',
    colorToken: 'orange',
    iconKey: 'utensils',
    isArchived: false,
    parent: null,
  },
  subcategories: [
    {
      object: 'budget.item',
      id: 'budget-market',
      categoryId: 'cat-market',
      yearMonth: '2026-12',
      limitCents: 40000,
      spentEffectiveCents: 20000,
      committedPendingCents: 0,
      consumedTotalCents: 20000,
      remainingCents: 20000,
      exceededCents: 0,
      consumedRatio: 0.5,
      status: 'ON_TRACK',
      dailyAllowanceCents: 1250,
      transactionCount: 2,
      averageTicketCents: 10000,
      subcategoriesAllocatedCents: null,
      subcategoriesUnallocatedCents: null,
      category: {
        id: 'cat-market',
        displayName: 'Mercado',
        colorToken: null,
        iconKey: null,
        isArchived: false,
        parent: {
          id: 'cat-food',
          displayName: 'Alimentação',
          colorToken: 'orange',
          iconKey: 'utensils',
          isArchived: false,
        },
      },
      subcategories: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
})

describe('BudgetItemCard', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('masks all card and subcategory monetary values when privacyLevel is all while keeping percentages and counts visible', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })

    const { container } = render(
      <MemoryRouter>
        <BudgetItemCard
          item={makeItem()}
          periodType="CURRENT"
          calendar={BASE_CALENDAR}
          isEditingLocked={false}
          expanded={true}
          onToggleExpand={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          onAddSubcategoryBudget={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(container.textContent).not.toMatch(
      /1\.000,00|400,00|600,00|300,00|100,00|37,50|200,00|12,50/
    )
    expect(screen.getAllByText('R$ ****').length).toBeGreaterThanOrEqual(10)
    expect(screen.getByText('40% utilizado')).toBeInTheDocument()
    expect(screen.getByText(/4 lançamentos/)).toBeInTheDocument()
    expect(screen.getByText(/\(50%\)/)).toBeInTheDocument()
  })

  it('keeps card and subcategory monetary values visible as scope="detail" when privacyLevel is balances', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })

    render(
      <MemoryRouter>
        <BudgetItemCard
          item={makeItem()}
          periodType="CURRENT"
          calendar={BASE_CALENDAR}
          isEditingLocked={false}
          expanded={true}
          onToggleExpand={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          onAddSubcategoryBudget={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.queryByText('R$ ****')).not.toBeInTheDocument()
    expect(screen.getAllByText(/400,00/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/1\.000,00/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/200,00/).length).toBeGreaterThanOrEqual(1)
  })
})
