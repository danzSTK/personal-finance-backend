import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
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
})
