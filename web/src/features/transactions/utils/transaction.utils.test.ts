import { describe, expect, it } from 'vitest'
import type { Transaction } from '../types/transaction.types'
import {
  getTransactionDayTotal,
  groupTransactionsByDate,
} from './transaction.utils'

const makeTransaction = (
  overrides: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'amountCents' | 'date'>
): Transaction => ({
  accountId: 'acc-1',
  destinationAccountId: null,
  categoryId: 'cat-1',
  status: 'EFFECTIVE',
  effectiveAt: `${overrides.date}T10:00:00.000Z`,
  description: 'Lançamento teste',
  direction: null,
  attachmentsCount: 0,
  createdAt: `${overrides.date}T10:00:00.000Z`,
  updatedAt: `${overrides.date}T10:00:00.000Z`,
  ...overrides,
})

describe('getTransactionDayTotal', () => {
  it('calcula dia apenas com receitas como plus e income', () => {
    const total = getTransactionDayTotal([
      { type: 'INCOME', amountCents: 120000, direction: null },
      { type: 'INCOME', amountCents: 30050, direction: null },
    ])

    expect(total).toEqual({
      amountCents: 150050,
      sign: 'plus',
      tone: 'income',
    })
  })

  it('calcula dia apenas com despesas como minus e expense', () => {
    const total = getTransactionDayTotal([
      { type: 'EXPENSE', amountCents: 28000, direction: null },
      { type: 'EXPENSE', amountCents: 4500, direction: null },
    ])

    expect(total).toEqual({
      amountCents: 32500,
      sign: 'minus',
      tone: 'expense',
    })
  })

  it('calcula dia misto receita e despesa com saldo líquido positivo, negativo e zerado', () => {
    expect(
      getTransactionDayTotal([
        { type: 'INCOME', amountCents: 100000, direction: null },
        { type: 'EXPENSE', amountCents: 40000, direction: null },
      ])
    ).toEqual({
      amountCents: 60000,
      sign: 'plus',
      tone: 'income',
    })

    expect(
      getTransactionDayTotal([
        { type: 'INCOME', amountCents: 25000, direction: null },
        { type: 'EXPENSE', amountCents: 70000, direction: null },
      ])
    ).toEqual({
      amountCents: 45000,
      sign: 'minus',
      tone: 'expense',
    })

    expect(
      getTransactionDayTotal([
        { type: 'INCOME', amountCents: 50000, direction: null },
        { type: 'EXPENSE', amountCents: 50000, direction: null },
      ])
    ).toEqual({
      amountCents: 0,
      sign: 'none',
      tone: 'neutral',
    })
  })

  it('ignora transferências no saldo líquido de dias mistos com despesa', () => {
    const total = getTransactionDayTotal([
      { type: 'EXPENSE', amountCents: 28000, direction: null },
      { type: 'TRANSFER', amountCents: 50000, direction: null },
    ])

    expect(total).toEqual({
      amountCents: 28000,
      sign: 'minus',
      tone: 'expense',
    })
  })

  it('soma transferências como none e neutral quando não há impacto de fluxo no dia', () => {
    const total = getTransactionDayTotal([
      { type: 'TRANSFER', amountCents: 50000, direction: null },
      { type: 'TRANSFER', amountCents: 15000, direction: null },
    ])

    expect(total).toEqual({
      amountCents: 65000,
      sign: 'none',
      tone: 'neutral',
    })
  })

  it('considera direção INCREASE e DECREASE em transações ADJUSTMENT', () => {
    expect(
      getTransactionDayTotal([
        { type: 'ADJUSTMENT', amountCents: 25000, direction: 'INCREASE' },
        { type: 'ADJUSTMENT', amountCents: 10000, direction: 'DECREASE' },
      ])
    ).toEqual({
      amountCents: 15000,
      sign: 'plus',
      tone: 'income',
    })

    expect(
      getTransactionDayTotal([
        { type: 'ADJUSTMENT', amountCents: 10000, direction: 'INCREASE' },
        { type: 'ADJUSTMENT', amountCents: 30000, direction: 'DECREASE' },
      ])
    ).toEqual({
      amountCents: 20000,
      sign: 'minus',
      tone: 'expense',
    })
  })
})

describe('groupTransactionsByDate', () => {
  it('agrupa lançamentos preservando a ordem e inclui o total calculado por dia', () => {
    const grouped = groupTransactionsByDate([
      makeTransaction({
        id: 'tx-1',
        type: 'EXPENSE',
        amountCents: 28000,
        date: '2026-11-29',
      }),
      makeTransaction({
        id: 'tx-2',
        type: 'TRANSFER',
        amountCents: 50000,
        destinationAccountId: 'acc-2',
        date: '2026-11-29',
      }),
      makeTransaction({
        id: 'tx-3',
        type: 'INCOME',
        amountCents: 120000,
        date: '2026-11-25',
      }),
      makeTransaction({
        id: 'tx-4',
        type: 'TRANSFER',
        amountCents: 30000,
        destinationAccountId: 'acc-2',
        date: '2026-11-24',
      }),
    ])

    expect(grouped).toHaveLength(3)
    expect(grouped[0]).toMatchObject({
      date: '2026-11-29',
      label: '29/11/2026',
      total: { amountCents: 28000, sign: 'minus', tone: 'expense' },
    })
    expect(grouped[0].transactions).toHaveLength(2)

    expect(grouped[1]).toMatchObject({
      date: '2026-11-25',
      label: '25/11/2026',
      total: { amountCents: 120000, sign: 'plus', tone: 'income' },
    })
    expect(grouped[1].transactions).toHaveLength(1)

    expect(grouped[2]).toMatchObject({
      date: '2026-11-24',
      label: '24/11/2026',
      total: { amountCents: 30000, sign: 'none', tone: 'neutral' },
    })
    expect(grouped[2].transactions).toHaveLength(1)
  })
})
