import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import {
  MASKED_MONEY_ARIA_LABEL,
  MASKED_MONEY_VALUE,
} from '@/shared/utils/moneyPrivacy.utils'
import type { Account } from '@/features/accounts/types/account.types'
import {
  resolveCategoryColorOption,
  type Category,
  type CategoryTreeItem,
} from '@/features/categories'
import type { Transaction } from '../../types/transaction.types'
import { TransactionsTable } from './TransactionsTable'

const accounts: Account[] = [
  {
    object: 'account.item',
    id: 'acc-1',
    name: 'Conta principal',
    type: 'BANK',
    initialBalanceCents: 100000,
    templateId: null,
    template: null,
    color: '#2563EB',
    icon: 'wallet',
    includeInTotal: true,
    isDefault: true,
    isArchived: false,
    balance: { currentCents: 100000 },
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  },
  {
    object: 'account.item',
    id: 'acc-2',
    name: 'Reserva',
    type: 'INVESTMENT',
    initialBalanceCents: 50000,
    templateId: null,
    template: null,
    color: '#16A34A',
    icon: 'piggy-bank',
    includeInTotal: true,
    isDefault: false,
    isArchived: false,
    balance: { currentCents: 50000 },
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  },
]

const categories: Category[] = [
  {
    id: 'cat-1',
    parentId: null,
    name: 'restaurante',
    displayName: 'Restaurante',
    description: null,
    type: 'EXPENSE',
    colorToken: 'amber',
    iconKey: 'utensils',
    isSystem: false,
    includeInReports: true,
    isArchived: false,
    archivedAt: null,
    sortOrder: 1,
    isEditable: true,
    isVisibleInManagement: true,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  },
]

const transactions: Transaction[] = [
  {
    id: 'tx-1',
    accountId: 'acc-1',
    destinationAccountId: null,
    categoryId: 'cat-1',
    type: 'EXPENSE',
    status: 'PENDING',
    amountCents: 28000,
    date: '2026-11-29',
    effectiveAt: null,
    description: 'Jantar de aniversário',
    direction: null,
    attachmentsCount: 2,
    createdAt: '2026-11-20T12:00:00.000Z',
    updatedAt: '2026-11-20T12:00:00.000Z',
  },
  {
    id: 'tx-2',
    accountId: 'acc-1',
    destinationAccountId: 'acc-2',
    categoryId: '',
    type: 'TRANSFER',
    status: 'EFFECTIVE',
    amountCents: 50000,
    date: '2026-11-29',
    effectiveAt: '2026-11-29T14:00:00.000Z',
    description: 'Reserva mensal',
    direction: null,
    attachmentsCount: 0,
    createdAt: '2026-11-29T14:00:00.000Z',
    updatedAt: '2026-11-29T14:00:00.000Z',
  },
  {
    id: 'tx-3',
    accountId: 'acc-1',
    destinationAccountId: null,
    categoryId: 'cat-1',
    type: 'INCOME',
    status: 'EFFECTIVE',
    amountCents: 120000,
    date: '2026-11-25',
    effectiveAt: '2026-11-25T09:30:00.000Z',
    description: 'Freelance',
    direction: null,
    attachmentsCount: 0,
    createdAt: '2026-11-25T09:30:00.000Z',
    updatedAt: '2026-11-25T09:30:00.000Z',
  },
]

describe('TransactionsTable', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('agrupa transações por dia com divisores padronizados em desktop e mobile', () => {
    render(
      <TransactionsTable
        transactions={transactions}
        accounts={accounts}
        categories={categories}
        isMutating={false}
        onConfirm={vi.fn()}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    )

    const nov29Dividers = screen.getAllByRole('separator', {
      name: 'Lançamentos de 29/11/2026',
    })
    const nov25Dividers = screen.getAllByRole('separator', {
      name: 'Lançamentos de 25/11/2026',
    })

    // 1 divisor no desktop + 1 divisor no mobile por dia único
    expect(nov29Dividers).toHaveLength(2)
    expect(nov25Dividers).toHaveLength(2)

    const [desktopNov29, mobileNov29] = nov29Dividers
    // Desktop: data à esquerda, linha no meio, total à direita
    expect(desktopNov29.children).toHaveLength(3)
    expect(desktopNov29.children[0]).toHaveTextContent('29/11/2026')
    expect(desktopNov29.children[1]).toHaveClass('h-px', 'flex-1')
    expect(desktopNov29.children[2]).toHaveTextContent('- R$ 280,00')

    // Mobile: linha à esquerda, bloco centralizado (data · total), linha à direita
    expect(mobileNov29.children).toHaveLength(3)
    expect(mobileNov29.children[0]).toHaveClass('h-px', 'flex-1')
    expect(mobileNov29.children[1]).toHaveClass('inline-flex', 'shrink-0')
    expect(mobileNov29.children[1]).toHaveTextContent('29/11/2026·- R$ 280,00')
    expect(mobileNov29.children[2]).toHaveClass('h-px', 'flex-1')
  })

  it('exibe o total formatado do dia nos divisores em desktop e mobile', () => {
    render(
      <TransactionsTable
        transactions={transactions}
        accounts={accounts}
        categories={categories}
        isMutating={false}
        onConfirm={vi.fn()}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    )

    const nov29Dividers = screen.getAllByRole('separator', {
      name: 'Lançamentos de 29/11/2026',
    })
    const nov25Dividers = screen.getAllByRole('separator', {
      name: 'Lançamentos de 25/11/2026',
    })

    expect(nov29Dividers).toHaveLength(2)
    for (const divider of nov29Dividers) {
      const totalEl = within(divider).getByText('- R$ 280,00')
      expect(totalEl).toHaveClass('text-state-expense')
      expect(totalEl).toHaveAttribute('data-money-masked', 'false')
    }

    expect(nov25Dividers).toHaveLength(2)
    for (const divider of nov25Dividers) {
      const totalEl = within(divider).getByText('+ R$ 1.200,00')
      expect(totalEl).toHaveClass('text-state-income')
      expect(totalEl).toHaveAttribute('data-money-masked', 'false')
    }
  })

  it('mascara o total do divisor nos modos balances e all sem vazar valor em aria-label nem texto', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })

    const { rerender } = render(
      <TransactionsTable
        transactions={transactions}
        accounts={accounts}
        categories={categories}
        isMutating={false}
        onConfirm={vi.fn()}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    )

    const assertDividersMasked = () => {
      const nov29Dividers = screen.getAllByRole('separator', {
        name: 'Lançamentos de 29/11/2026',
      })
      const nov25Dividers = screen.getAllByRole('separator', {
        name: 'Lançamentos de 25/11/2026',
      })

      expect(nov29Dividers).toHaveLength(2)
      for (const divider of nov29Dividers) {
        expect(divider).toHaveAttribute('aria-label', 'Lançamentos de 29/11/2026')
        expect(divider.textContent).not.toContain('280')
        const maskedEl = within(divider).getByText(`- ${MASKED_MONEY_VALUE}`)
        expect(maskedEl).toHaveAttribute('aria-label', MASKED_MONEY_ARIA_LABEL)
        expect(maskedEl).toHaveAttribute('data-money-masked', 'true')
        expect(maskedEl).toHaveClass('text-state-expense')
      }

      expect(nov25Dividers).toHaveLength(2)
      for (const divider of nov25Dividers) {
        expect(divider).toHaveAttribute('aria-label', 'Lançamentos de 25/11/2026')
        expect(divider.textContent).not.toContain('1.200')
        const maskedEl = within(divider).getByText(`+ ${MASKED_MONEY_VALUE}`)
        expect(maskedEl).toHaveAttribute('aria-label', MASKED_MONEY_ARIA_LABEL)
        expect(maskedEl).toHaveAttribute('data-money-masked', 'true')
        expect(maskedEl).toHaveClass('text-state-income')
      }
    }

    assertDividersMasked()

    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })
    rerender(
      <TransactionsTable
        transactions={transactions}
        accounts={accounts}
        categories={categories}
        isMutating={false}
        onConfirm={vi.fn()}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    )

    assertDividersMasked()
  })

  it('exibe direção, sinal e cor corretos para transações ADJUSTMENT', () => {
    const adjustmentTransactions: Transaction[] = [
      {
        id: 'adj-inc',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: 'tech-adj',
        type: 'ADJUSTMENT',
        status: 'EFFECTIVE',
        amountCents: 25000,
        date: '2026-11-26',
        effectiveAt: '2026-11-26T10:00:00.000Z',
        description: 'Correção de saldo a maior',
        direction: 'INCREASE',
        attachmentsCount: 0,
        createdAt: '2026-11-26T10:00:00.000Z',
        updatedAt: '2026-11-26T10:00:00.000Z',
      },
      {
        id: 'adj-dec',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: 'tech-adj',
        type: 'ADJUSTMENT',
        status: 'EFFECTIVE',
        amountCents: 15000,
        date: '2026-11-26',
        effectiveAt: '2026-11-26T11:00:00.000Z',
        description: 'Tarifa esquecida',
        direction: 'DECREASE',
        attachmentsCount: 0,
        createdAt: '2026-11-26T11:00:00.000Z',
        updatedAt: '2026-11-26T11:00:00.000Z',
      },
    ]

    render(
      <TransactionsTable
        transactions={adjustmentTransactions}
        accounts={accounts}
        categories={categories}
        isMutating={false}
        onConfirm={vi.fn()}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    )

    expect(screen.getAllByText('Ajuste · Acréscimo').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Ajuste · Redução').length).toBeGreaterThan(0)
    expect(
      screen.getAllByText('+ R$ 250,00').every((el) =>
        el.className.includes('text-state-income')
      )
    ).toBe(true)
    expect(
      screen.getAllByText('− R$ 150,00').every((el) =>
        el.className.includes('text-state-expense')
      )
    ).toBe(true)
  })

  it('exibe FiscalNoteBadge apenas quando hasFiscalNote é true e ação Vincular NFC-e só para EXPENSE sem nota', async () => {
    const user = userEvent.setup()
    const onLinkFiscalNote = vi.fn()
    const onOpenDetails = vi.fn()
    const expenseWithNote: Transaction = {
      ...transactions[0],
      id: 'tx-expense-note',
      description: 'Compra no mercado',
      hasFiscalNote: true,
    }
    const expenseWithoutNote: Transaction = {
      ...transactions[0],
      id: 'tx-expense-no-note',
      description: 'Farmácia',
      hasFiscalNote: false,
    }
    const incomeTransaction: Transaction = {
      ...transactions[2],
      id: 'tx-income',
      description: 'Salário',
      hasFiscalNote: false,
    }

    render(
      <TransactionsTable
        transactions={[
          expenseWithNote,
          expenseWithoutNote,
          transactions[1],
          incomeTransaction,
        ]}
        accounts={accounts}
        categories={categories}
        isMutating={false}
        onConfirm={vi.fn()}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onOpenDetails={onOpenDetails}
        onLinkFiscalNote={onLinkFiscalNote}
      />
    )

    // Badge deve aparecer em desktop e mobile para a despesa com nota (2 ocorrências)
    expect(
      screen.getAllByLabelText('Nota fiscal vinculada (NFC-e)')
    ).toHaveLength(2)

    // EXPENSE sem nota deve exibir "Vincular NFC-e" e acionar callback sem propagar para onOpenDetails
    await user.click(
      screen.getByRole('button', { name: 'Abrir ações de Farmácia' })
    )
    const linkAction = await screen.findByRole('menuitem', {
      name: 'Vincular NFC-e',
    })
    await user.click(linkAction)
    expect(onLinkFiscalNote).toHaveBeenCalledWith(expenseWithoutNote)
    expect(onOpenDetails).not.toHaveBeenCalled()

    // EXPENSE com nota não deve exibir "Vincular NFC-e"
    await user.click(
      screen.getByRole('button', { name: 'Abrir ações de Compra no mercado' })
    )
    expect(
      screen.queryByRole('menuitem', { name: 'Vincular NFC-e' })
    ).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    // INCOME não deve exibir "Vincular NFC-e"
    await user.click(
      screen.getByRole('button', { name: 'Abrir ações de Salário' })
    )
    expect(
      screen.queryByRole('menuitem', { name: 'Vincular NFC-e' })
    ).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    // TRANSFER não deve exibir "Vincular NFC-e"
    await user.click(
      screen.getByRole('button', { name: 'Abrir ações de Reserva mensal' })
    )
    expect(
      screen.queryByRole('menuitem', { name: 'Vincular NFC-e' })
    ).not.toBeInTheDocument()
  })

  it('não propaga cliques do menu de ações para onOpenDetails da linha', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onEdit = vi.fn()
    const onDelete = vi.fn()
    const onLinkFiscalNote = vi.fn()
    const onOpenDetails = vi.fn()
    const expenseWithoutNote: Transaction = {
      ...transactions[0],
      id: 'tx-expense-actions',
      description: 'Supermercado Central',
      hasFiscalNote: false,
    }

    render(
      <TransactionsTable
        transactions={[expenseWithoutNote]}
        accounts={accounts}
        categories={categories}
        isMutating={false}
        onConfirm={onConfirm}
        onDelete={onDelete}
        onEdit={onEdit}
        onOpenDetails={onOpenDetails}
        onLinkFiscalNote={onLinkFiscalNote}
      />
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Abrir ações de Supermercado Central',
      })
    )
    await user.click(
      await screen.findByRole('menuitem', { name: 'Vincular NFC-e' })
    )
    expect(onLinkFiscalNote).toHaveBeenCalledTimes(1)
    expect(onLinkFiscalNote).toHaveBeenCalledWith(expenseWithoutNote)
    expect(onOpenDetails).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('button', {
        name: 'Abrir ações de Supermercado Central',
      })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }))
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith(expenseWithoutNote)
    expect(onOpenDetails).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('button', {
        name: 'Abrir ações de Supermercado Central',
      })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Excluir' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onDelete).toHaveBeenCalledWith(expenseWithoutNote)
    expect(onOpenDetails).not.toHaveBeenCalled()
  })

  it('exibe Pai › Subcategoria com herança visual em desktop e mobile inclusive para subcategoria arquivada', () => {
    const hierarchicalCategories: CategoryTreeItem[] = [
      {
        object: 'category.tree_item',
        id: 'root-food',
        parentId: null,
        name: 'alimentacao',
        displayName: 'Alimentação',
        description: null,
        type: 'EXPENSE',
        colorToken: 'orange',
        iconKey: 'utensils',
        isSystem: false,
        includeInReports: true,
        isArchived: false,
        archivedAt: null,
        sortOrder: 1,
        isEditable: true,
        isVisibleInManagement: true,
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T10:00:00.000Z',
        children: [
          {
            object: 'category.item',
            id: 'child-food-market',
            parentId: 'root-food',
            name: 'supermercado',
            displayName: 'Supermercado',
            description: null,
            type: 'EXPENSE',
            colorToken: null,
            iconKey: null,
            isSystem: false,
            includeInReports: true,
            isArchived: false,
            archivedAt: null,
            sortOrder: 1,
            isEditable: true,
            isVisibleInManagement: true,
            createdAt: '2026-10-01T10:00:00.000Z',
            updatedAt: '2026-10-01T10:00:00.000Z',
          },
          {
            object: 'category.item',
            id: 'child-food-archived',
            parentId: 'root-food',
            name: 'delivery-antigo',
            displayName: 'Delivery antigo',
            description: null,
            type: 'EXPENSE',
            colorToken: null,
            iconKey: null,
            isSystem: false,
            includeInReports: true,
            isArchived: true,
            archivedAt: '2026-10-15T10:00:00.000Z',
            sortOrder: 2,
            isEditable: true,
            isVisibleInManagement: true,
            createdAt: '2026-10-01T10:00:00.000Z',
            updatedAt: '2026-10-15T10:00:00.000Z',
          },
        ],
      },
    ]

    const expectedInheritedColor = resolveCategoryColorOption(
      hierarchicalCategories[0].children[0],
      hierarchicalCategories[0],
      'EXPENSE'
    ).hex

    const subTransactions: Transaction[] = [
      {
        ...transactions[0],
        id: 'tx-sub-active',
        categoryId: 'child-food-market',
        description: 'Feira mensal',
      },
      {
        ...transactions[0],
        id: 'tx-sub-archived',
        categoryId: 'child-food-archived',
        description: 'Pedido antigo',
      },
    ]

    render(
      <TransactionsTable
        transactions={subTransactions}
        accounts={accounts}
        categories={hierarchicalCategories}
        isMutating={false}
        onConfirm={vi.fn()}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    )

    const activeDesktopLabel = screen.getByTitle('Alimentação › Supermercado')
    expect(activeDesktopLabel).toHaveTextContent('Alimentação › Supermercado')
    expect(activeDesktopLabel.previousElementSibling).toHaveStyle({
      backgroundColor: expectedInheritedColor,
    })
    expect(
      screen.getByTitle('Alimentação › Supermercado | Conta principal')
    ).toBeInTheDocument()

    const archivedDesktopLabel = screen.getByTitle(
      'Alimentação › Delivery antigo'
    )
    expect(archivedDesktopLabel).toHaveTextContent(
      'Alimentação › Delivery antigo'
    )
    expect(archivedDesktopLabel.previousElementSibling).toHaveStyle({
      backgroundColor: expectedInheritedColor,
    })
    expect(
      screen.getByTitle('Alimentação › Delivery antigo | Conta principal')
    ).toBeInTheDocument()
  })

  it('mantém valores das linhas visíveis no modo balances e mascara preservando sinais no modo all (scope="detail" vs scope="balance")', () => {
    const sampleTransactions: Transaction[] = [
      ...transactions,
      {
        id: 'adj-dec',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: 'tech-adj',
        type: 'ADJUSTMENT',
        status: 'EFFECTIVE',
        amountCents: 15000,
        date: '2026-11-24',
        effectiveAt: '2026-11-24T11:00:00.000Z',
        description: 'Tarifa esquecida',
        direction: 'DECREASE',
        attachmentsCount: 0,
        createdAt: '2026-11-24T11:00:00.000Z',
        updatedAt: '2026-11-24T11:00:00.000Z',
      },
    ]

    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'balances' })

    const { rerender } = render(
      <TransactionsTable
        transactions={sampleTransactions}
        accounts={accounts}
        categories={categories}
        isMutating={false}
        onConfirm={vi.fn()}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    )

    expect(screen.getAllByText('R$ 280,00')).toHaveLength(2)
    expect(screen.getAllByText('+ R$ 1.200,00')).toHaveLength(2)
    expect(screen.getAllByText('− R$ 150,00')).toHaveLength(2)
    // Apenas os 3 divisores (desktop + mobile = 6) usam scope="balance"
    expect(screen.getAllByLabelText(MASKED_MONEY_ARIA_LABEL)).toHaveLength(6)

    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })
    rerender(
      <TransactionsTable
        transactions={sampleTransactions}
        accounts={accounts}
        categories={categories}
        isMutating={false}
        onConfirm={vi.fn()}
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    )

    expect(screen.queryByText('R$ 280,00')).not.toBeInTheDocument()
    expect(screen.queryByText('+ R$ 1.200,00')).not.toBeInTheDocument()
    expect(screen.queryByText('− R$ 150,00')).not.toBeInTheDocument()
    // 4 transações (8) + 3 divisores (6) = 14
    expect(screen.getAllByLabelText(MASKED_MONEY_ARIA_LABEL)).toHaveLength(14)

    const maskedPlus = screen.getAllByText(`+ ${MASKED_MONEY_VALUE}`)
    expect(maskedPlus).toHaveLength(4)
    expect(
      maskedPlus.every((el) => el.className.includes('text-state-income'))
    ).toBe(true)

    const maskedMinus = screen.getAllByText(`− ${MASKED_MONEY_VALUE}`)
    expect(maskedMinus).toHaveLength(2)
    expect(
      maskedMinus.every((el) => el.className.includes('text-state-expense'))
    ).toBe(true)
  })
})
