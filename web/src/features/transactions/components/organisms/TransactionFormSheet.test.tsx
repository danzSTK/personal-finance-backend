import type { PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { api } from '@/features/auth/api/auth.api'
import { formatCurrencyFromCents } from '@/shared/utils/formatters'
import type { Transaction } from '../../types/transaction.types'
import { TransactionFormSheet } from './TransactionFormSheet'

beforeAll(() => {
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = vi.fn()
  }
  if (typeof Element.prototype.hasPointerCapture !== 'function') {
    Element.prototype.hasPointerCapture = vi.fn(() => false)
  }
  if (typeof Element.prototype.setPointerCapture !== 'function') {
    Element.prototype.setPointerCapture = vi.fn()
  }
  if (typeof Element.prototype.releasePointerCapture !== 'function') {
    Element.prototype.releasePointerCapture = vi.fn()
  }
})

vi.mock('@/shared/hooks/use-mobile', () => ({
  useIsMobile: () => false,
}))

vi.mock('@/features/auth/api/auth.api', () => ({
  api: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn(),
    delete: vi.fn(),
    patch: vi.fn(),
  },
}))

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

const mockExpense: Transaction = {
  id: 'tx-1',
  accountId: 'acc-1',
  destinationAccountId: null,
  categoryId: 'cat-1',
  type: 'EXPENSE',
  status: 'EFFECTIVE',
  amountCents: 28000,
  date: '2026-10-25',
  effectiveAt: '2026-10-25T12:00:00.000Z',
  description: 'Jantar',
  direction: null,
  attachmentsCount: 0,
  createdAt: '2026-10-25T12:00:00.000Z',
  updatedAt: '2026-10-25T12:00:00.000Z',
}

interface EditTypeCase {
  name: string
  transaction: Transaction
  typeLabel: string
  descriptionLabel: string
}

const editCases: EditTypeCase[] = [
  {
    name: 'despesa',
    transaction: mockExpense,
    typeLabel: 'Despesa',
    descriptionLabel: 'Descrição',
  },
  {
    name: 'despesa com NFC-e vinculada',
    transaction: { ...mockExpense, hasFiscalNote: true },
    typeLabel: 'Despesa',
    descriptionLabel: 'Descrição',
  },
  {
    name: 'receita',
    transaction: { ...mockExpense, type: 'INCOME' },
    typeLabel: 'Receita',
    descriptionLabel: 'Descrição',
  },
  {
    name: 'transferência',
    transaction: {
      ...mockExpense,
      type: 'TRANSFER',
      destinationAccountId: 'acc-2',
    },
    typeLabel: 'Transferência',
    descriptionLabel: 'Descrição',
  },
  {
    name: 'ajuste',
    transaction: {
      ...mockExpense,
      type: 'ADJUSTMENT',
      categoryId: 'tech-adj',
      direction: 'INCREASE',
    },
    typeLabel: 'Ajuste',
    descriptionLabel: 'Motivo',
  },
]

describe('TransactionFormSheet', () => {
  it('renderiza seção de comprovantes na criação de despesa sem placeholder em breve', () => {
    render(
      <TransactionFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        accounts={[]}
        categories={[]}
        onOpenChange={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )

    expect(screen.getByText('Comprovantes')).toBeInTheDocument()
    expect(screen.getByText('Adicionar')).toBeInTheDocument()
    expect(screen.queryByText(/em breve/i)).not.toBeInTheDocument()
  })

  it('renderiza galeria de comprovantes na edição de despesa sem placeholder em breve', async () => {
    render(
      <TransactionFormSheet
        state={{ mode: 'edit', transaction: mockExpense }}
        accounts={[]}
        categories={[]}
        onOpenChange={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )

    expect(screen.getByText('Comprovantes')).toBeInTheDocument()
    expect(await screen.findByText('Adicionar')).toBeInTheDocument()
    expect(screen.queryByText(/em breve/i)).not.toBeInTheDocument()
  })

  it('não exibe comprovantes nem placeholder em breve para transferências', () => {
    render(
      <TransactionFormSheet
        state={{ mode: 'create', type: 'TRANSFER' }}
        accounts={[]}
        categories={[]}
        onOpenChange={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )

    expect(screen.queryByText('Comprovantes')).not.toBeInTheDocument()
    expect(screen.queryByText(/em breve/i)).not.toBeInTheDocument()
  })

  it('permite editar ADJUSTMENT com seletor de direção, motivo obrigatório e envio diff-only', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const mockAdjustment: Transaction = {
      id: 'adj-edit-1',
      accountId: 'acc-1',
      destinationAccountId: null,
      categoryId: 'tech-adj',
      type: 'ADJUSTMENT',
      status: 'EFFECTIVE',
      amountCents: 15000,
      date: '2026-11-25',
      effectiveAt: '2026-11-25T12:00:00.000Z',
      description: 'Reajuste inicial',
      direction: 'INCREASE',
      attachmentsCount: 0,
      createdAt: '2026-11-25T12:00:00.000Z',
      updatedAt: '2026-11-25T12:00:00.000Z',
    }

    vi.mocked(api.patch).mockResolvedValueOnce({
      data: {
        ...mockAdjustment,
        direction: 'DECREASE',
        description: 'Motivo atualizado',
      },
    })

    render(
      <TransactionFormSheet
        state={{ mode: 'edit', transaction: mockAdjustment }}
        accounts={[
          {
            object: 'account.item',
            id: 'acc-1',
            name: 'Conta principal',
            type: 'BANK',
            initialBalanceCents: 100000,
            templateId: null,
            template: null,
            color: null,
            icon: null,
            includeInTotal: true,
            isDefault: true,
            isArchived: false,
            balance: { currentCents: 100000 },
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
        ]}
        categories={[]}
        onOpenChange={onOpenChange}
      />,
      { wrapper: createWrapper() }
    )

    expect(screen.getByText('Editar ajuste')).toBeInTheDocument()
    expect(screen.queryByText('Categoria')).not.toBeInTheDocument()
    expect(screen.queryByText('Comprovantes')).not.toBeInTheDocument()

    const reasonInput = screen.getByLabelText('Motivo')
    await user.clear(reasonInput)
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(
      await screen.findByText('Informe o motivo do ajuste.')
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Redução (−)' }))
    await user.type(reasonInput, 'Motivo atualizado')
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/transactions/adj-edit-1', {
        direction: 'DECREASE',
        description: 'Motivo atualizado',
      })
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  it('preserva tipo Ajuste, título e seletor de direção na transição real de state null para edit de ADJUSTMENT', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const mockAdjustment: Transaction = {
      id: 'adj-reg-1',
      accountId: 'acc-1',
      destinationAccountId: null,
      categoryId: 'tech-adj',
      type: 'ADJUSTMENT',
      status: 'EFFECTIVE',
      amountCents: 20000,
      date: '2026-11-25',
      effectiveAt: '2026-11-25T12:00:00.000Z',
      description: 'Ajuste conferido',
      direction: 'INCREASE',
      attachmentsCount: 0,
      createdAt: '2026-11-25T12:00:00.000Z',
      updatedAt: '2026-11-25T12:00:00.000Z',
    }
    const accounts = [
      {
        object: 'account.item' as const,
        id: 'acc-1',
        name: 'Conta principal',
        type: 'BANK' as const,
        initialBalanceCents: 100000,
        templateId: null,
        template: null,
        color: null,
        icon: null,
        includeInTotal: true,
        isDefault: true,
        isArchived: false,
        balance: { currentCents: 100000 },
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-01T10:00:00.000Z',
      },
    ]

    vi.mocked(api.patch).mockResolvedValueOnce({
      data: {
        ...mockAdjustment,
        direction: 'DECREASE',
      },
    })

    const { rerender } = render(
      <TransactionFormSheet
        state={null}
        accounts={accounts}
        categories={[]}
        onOpenChange={onOpenChange}
      />,
      { wrapper: createWrapper() }
    )

    rerender(
      <TransactionFormSheet
        state={{ mode: 'edit', transaction: mockAdjustment }}
        accounts={accounts}
        categories={[]}
        onOpenChange={onOpenChange}
      />
    )

    expect(await screen.findByText('Editar ajuste')).toBeInTheDocument()
    expect(screen.getByText('Tipo')).toBeInTheDocument()
    expect(screen.getByText('Ajuste')).toBeInTheDocument()
    expect(
      screen.queryByRole('combobox', { name: /tipo/i })
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/Invalid enum value/i)).not.toBeInTheDocument()
    expect(screen.queryByText('Categoria')).not.toBeInTheDocument()
    expect(screen.queryByText('Comprovantes')).not.toBeInTheDocument()

    const increaseButton = screen.getByRole('button', { name: 'Acréscimo (+)' })
    const decreaseButton = screen.getByRole('button', { name: 'Redução (−)' })
    expect(increaseButton).toHaveAttribute('aria-pressed', 'true')
    expect(decreaseButton).toHaveAttribute('aria-pressed', 'false')

    await user.click(decreaseButton)
    expect(decreaseButton).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/transactions/adj-reg-1', {
        direction: 'DECREASE',
      })
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  it('exibe atalho Importar via NFC-e na criação de EXPENSE e fecha o formulário ao acionar', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const onImportFiscalNote = vi.fn()

    render(
      <TransactionFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        accounts={[]}
        categories={[]}
        onOpenChange={onOpenChange}
        onImportFiscalNote={onImportFiscalNote}
      />,
      { wrapper: createWrapper() }
    )

    const importButton = screen.getByRole('button', {
      name: 'Importar via NFC-e',
    })
    expect(importButton).toBeInTheDocument()

    await user.click(importButton)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onImportFiscalNote).toHaveBeenCalledTimes(1)
  })

  it('não exibe atalho Importar via NFC-e para INCOME', () => {
    render(
      <TransactionFormSheet
        state={{ mode: 'create', type: 'INCOME' }}
        accounts={[]}
        categories={[]}
        onOpenChange={vi.fn()}
        onImportFiscalNote={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )

    expect(
      screen.queryByRole('button', { name: 'Importar via NFC-e' })
    ).not.toBeInTheDocument()
  })

  it.each(editCases)(
    'exibe o tipo como informação fixa e nunca o envia ao editar $name',
    async ({ transaction, typeLabel, descriptionLabel }) => {
      const user = userEvent.setup()
      const buildAccount = (id: string, name: string) => ({
        object: 'account.item' as const,
        id,
        name,
        type: 'BANK' as const,
        initialBalanceCents: 100000,
        templateId: null,
        template: null,
        color: null,
        icon: null,
        includeInTotal: true,
        isDefault: id === 'acc-1',
        isArchived: false,
        balance: { currentCents: 100000 },
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-01T10:00:00.000Z',
      })

      vi.mocked(api.patch).mockResolvedValueOnce({ data: transaction })

      render(
        <TransactionFormSheet
          state={{ mode: 'edit', transaction }}
          accounts={[
            buildAccount('acc-1', 'Conta principal'),
            buildAccount('acc-2', 'Reserva'),
          ]}
          categories={[]}
          onOpenChange={vi.fn()}
        />,
        { wrapper: createWrapper() }
      )

      expect(screen.getByText('Tipo')).toBeInTheDocument()
      expect(screen.getByText(typeLabel)).toBeInTheDocument()
      expect(
        screen.queryByRole('combobox', { name: /tipo/i })
      ).not.toBeInTheDocument()
      expect(screen.queryByText(/alterar o tipo/i)).not.toBeInTheDocument()

      const descriptionInput = screen.getByLabelText(descriptionLabel)
      await user.clear(descriptionInput)
      await user.type(descriptionInput, 'Descrição nova')
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' })
      )

      await waitFor(() => {
        expect(api.patch).toHaveBeenCalledWith(
          `/transactions/${transaction.id}`,
          { description: 'Descrição nova' }
        )
      })
    }
  )

  it('permite buscar e selecionar uma subcategoria ativa no combobox ao criar despesa', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const createdTransaction: Transaction = {
      ...mockExpense,
      id: 'tx-created-sub',
      categoryId: 'child-food-market',
      amountCents: 12500,
      description: 'Compras da semana',
    }
    vi.mocked(api.post).mockResolvedValueOnce({ data: createdTransaction })

    render(
      <TransactionFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        accounts={[
          {
            object: 'account.item',
            id: 'acc-1',
            name: 'Conta principal',
            type: 'BANK',
            initialBalanceCents: 100000,
            templateId: null,
            template: null,
            color: null,
            icon: null,
            includeInTotal: true,
            isDefault: true,
            isArchived: false,
            balance: { currentCents: 100000 },
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
        ]}
        categories={[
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
                name: 'arquivada',
                displayName: 'Arquivada',
                description: null,
                type: 'EXPENSE',
                colorToken: null,
                iconKey: null,
                isSystem: false,
                includeInReports: true,
                isArchived: true,
                archivedAt: '2026-10-10T10:00:00.000Z',
                sortOrder: 2,
                isEditable: true,
                isVisibleInManagement: true,
                createdAt: '2026-10-01T10:00:00.000Z',
                updatedAt: '2026-10-10T10:00:00.000Z',
              },
            ],
          },
        ]}
        onOpenChange={onOpenChange}
      />,
      { wrapper: createWrapper() }
    )

    await user.type(screen.getByLabelText('Valor'), '12500')
    await user.type(screen.getByLabelText('Descrição'), 'Compras da semana')

    await user.click(screen.getByRole('combobox', { name: 'Conta' }))
    await user.click(await screen.findByRole('option', { name: /Conta principal/i }))

    const categoryCombobox = screen.getByRole('combobox', { name: 'Categoria' })
    await user.click(categoryCombobox)
    expect(screen.queryByText('Arquivada')).not.toBeInTheDocument()

    await user.type(
      screen.getByPlaceholderText('Buscar categoria...'),
      'Supermercado'
    )
    await user.click(screen.getByRole('option'))
    expect(categoryCombobox).toHaveTextContent('Alimentação › Supermercado')

    await user.click(screen.getByRole('button', { name: 'Salvar despesa' }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/transactions',
        expect.objectContaining({
          accountId: 'acc-1',
          categoryId: 'child-food-market',
          type: 'EXPENSE',
          amountCents: 12500,
          description: 'Compras da semana',
        })
      )
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  it('permite editar apenas a descrição de lançamento legado acima de R$ 1 bilhão omitindo amountCents no PATCH', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const legacyExpense: Transaction = {
      ...mockExpense,
      id: 'tx-legacy-1',
      amountCents: 200_000_000_000,
      description: 'Lançamento antigo',
    }

    vi.mocked(api.patch).mockResolvedValueOnce({
      data: {
        ...legacyExpense,
        description: 'Lançamento antigo revisado',
      },
    })

    const { rerender } = render(
      <TransactionFormSheet
        state={null}
        accounts={[
          {
            object: 'account.item',
            id: 'acc-1',
            name: 'Conta principal',
            type: 'BANK',
            initialBalanceCents: 100000,
            templateId: null,
            template: null,
            color: null,
            icon: null,
            includeInTotal: true,
            isDefault: true,
            isArchived: false,
            balance: { currentCents: 100000 },
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
        ]}
        categories={[
          {
            object: 'category.item',
            id: 'cat-1',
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
          },
        ]}
        onOpenChange={onOpenChange}
      />,
      { wrapper: createWrapper() }
    )

    rerender(
      <TransactionFormSheet
        state={{ mode: 'edit', transaction: legacyExpense }}
        accounts={[
          {
            object: 'account.item',
            id: 'acc-1',
            name: 'Conta principal',
            type: 'BANK',
            initialBalanceCents: 100000,
            templateId: null,
            template: null,
            color: null,
            icon: null,
            includeInTotal: true,
            isDefault: true,
            isArchived: false,
            balance: { currentCents: 100000 },
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
        ]}
        categories={[
          {
            object: 'category.item',
            id: 'cat-1',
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
          },
        ]}
        onOpenChange={onOpenChange}
      />
    )

    const descriptionInput = await screen.findByLabelText('Descrição')
    await user.clear(descriptionInput)
    await user.type(descriptionInput, 'Lançamento antigo revisado')
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/transactions/tx-legacy-1', {
        description: 'Lançamento antigo revisado',
      })
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  it('exibe copy específica para 422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED mantendo o sheet aberto e os campos preenchidos', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()

    vi.mocked(api.post).mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        status: 422,
        data: {
          statusCode: 422,
          code: 'ACCOUNT_AMOUNT_LIMIT_EXCEEDED',
          message: 'raw account volume overflow',
          path: '/transactions',
          timestamp: '2026-12-22T12:00:00.000Z',
          details: null,
        },
      },
    })

    render(
      <TransactionFormSheet
        state={{ mode: 'create', type: 'EXPENSE' }}
        accounts={[
          {
            object: 'account.item',
            id: 'acc-1',
            name: 'Conta principal',
            type: 'BANK',
            initialBalanceCents: 100000,
            templateId: null,
            template: null,
            color: null,
            icon: null,
            includeInTotal: true,
            isDefault: true,
            isArchived: false,
            balance: { currentCents: 100000 },
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
        ]}
        categories={[
          {
            object: 'category.item',
            id: 'cat-1',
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
          },
        ]}
        onOpenChange={onOpenChange}
      />,
      { wrapper: createWrapper() }
    )

    const amountInput = screen.getByLabelText('Valor')
    const descriptionInput = screen.getByLabelText('Descrição')

    await user.type(amountInput, '50000')
    await user.type(descriptionInput, 'Despesa de alto volume')

    await user.click(screen.getByRole('combobox', { name: 'Conta' }))
    await user.click(
      await screen.findByRole('option', { name: /Conta principal/i })
    )

    await user.click(screen.getByRole('combobox', { name: 'Categoria' }))
    await user.click(await screen.findByRole('option', { name: /Alimentação/i }))

    await user.click(screen.getByRole('button', { name: 'Salvar despesa' }))

    expect(
      await screen.findByText('Limite de valores da conta atingido')
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Esta alteração ultrapassa o volume máximo suportado para a conta. Informe um valor menor ou escolha outra conta.'
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByText('raw account volume overflow')
    ).not.toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(amountInput).toHaveValue(formatCurrencyFromCents(50000))
    expect(descriptionInput).toHaveValue('Despesa de alto volume')
  })
})
