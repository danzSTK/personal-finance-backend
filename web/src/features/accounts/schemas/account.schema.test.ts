import { describe, expect, it } from 'vitest'
import {
  MAX_ACCOUNT_INITIAL_BALANCE_ERROR_MESSAGE,
  MAX_MONETARY_AMOUNT_CENTS,
} from '@/shared/config/monetary'
import {
  accountFormSchema,
  createCustomAccountSchema,
  createInstitutionalAccountSchema,
} from './account.schema'

const validAccount = {
  name: 'Conta principal',
  type: 'BANK' as const,
  colorToken: null,
  iconKey: null,
  includeInTotal: true,
  isDefault: false,
}

const validInstitutionalAccount = {
  name: 'Nubank',
  type: 'BANK' as const,
  templateId: '54066cca-075e-4300-923b-f5b36462aa1f',
  includeInTotal: true,
  isDefault: false,
}

const validAccountForm = {
  creationKind: 'custom' as const,
  ...validAccount,
}

describe('createCustomAccountSchema initialBalanceCents', () => {
  it.each([1, 123, 123456, MAX_MONETARY_AMOUNT_CENTS])(
    'aceita %i centavos sem conversão decimal',
    (value) => {
      const result = createCustomAccountSchema.safeParse({
        ...validAccount,
        initialBalanceCents: value,
      })

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.initialBalanceCents).toBe(value)
      }
    }
  )

  it('aceita zero e campo vazio', () => {
    expect(
      createCustomAccountSchema.safeParse({
        ...validAccount,
        initialBalanceCents: 0,
      }).success
    ).toBe(true)
    expect(
      createCustomAccountSchema.safeParse({
        ...validAccount,
        initialBalanceCents: '',
      }).success
    ).toBe(true)
  })

  it('rejeita saldo inicial negativo', () => {
    const result = createCustomAccountSchema.safeParse({
      ...validAccount,
      initialBalanceCents: -1,
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'O saldo inicial não pode ser negativo.'
      )
    }
  })

  it('rejeita saldo inicial acima de R$ 1 bilhão com mensagem clara', () => {
    const result = createCustomAccountSchema.safeParse({
      ...validAccount,
      initialBalanceCents: 100_000_000_001,
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['initialBalanceCents'])
      expect(result.error.issues[0]?.message).toBe(
        MAX_ACCOUNT_INITIAL_BALANCE_ERROR_MESSAGE
      )
      expect(result.error.issues[0]?.message).toBe(
        'O saldo inicial máximo é R$ 1.000.000.000,00.'
      )
    }
  })

  it('rejeita fração de centavo e inteiro inseguro', () => {
    expect(
      createCustomAccountSchema.safeParse({
        ...validAccount,
        initialBalanceCents: 1.5,
      }).success
    ).toBe(false)
    expect(
      createCustomAccountSchema.safeParse({
        ...validAccount,
        initialBalanceCents: Number.MAX_SAFE_INTEGER + 1,
      }).success
    ).toBe(false)
  })
})

describe('createInstitutionalAccountSchema', () => {
  it('exige um template institucional selecionado', () => {
    expect(
      createInstitutionalAccountSchema.safeParse({
        ...validInstitutionalAccount,
        templateId: '',
      }).success
    ).toBe(false)

    expect(
      createInstitutionalAccountSchema.safeParse(validInstitutionalAccount)
        .success
    ).toBe(true)
  })

  it('respeita o teto de R$ 1 bilhão no saldo inicial', () => {
    expect(
      createInstitutionalAccountSchema.safeParse({
        ...validInstitutionalAccount,
        initialBalanceCents: 100_000_000_000,
      }).success
    ).toBe(true)

    const overLimit = createInstitutionalAccountSchema.safeParse({
      ...validInstitutionalAccount,
      initialBalanceCents: 100_000_000_001,
    })

    expect(overLimit.success).toBe(false)
    if (!overLimit.success) {
      expect(overLimit.error.issues[0]?.path).toEqual(['initialBalanceCents'])
      expect(overLimit.error.issues[0]?.message).toBe(
        MAX_ACCOUNT_INITIAL_BALANCE_ERROR_MESSAGE
      )
    }
  })
})

describe('accountFormSchema', () => {
  it('respeita o teto de R$ 1 bilhão no saldo inicial', () => {
    expect(
      accountFormSchema.safeParse({
        ...validAccountForm,
        initialBalanceCents: 100_000_000_000,
      }).success
    ).toBe(true)

    const overLimit = accountFormSchema.safeParse({
      ...validAccountForm,
      initialBalanceCents: 100_000_000_001,
    })

    expect(overLimit.success).toBe(false)
    if (!overLimit.success) {
      expect(overLimit.error.issues[0]?.path).toEqual(['initialBalanceCents'])
      expect(overLimit.error.issues[0]?.message).toBe(
        MAX_ACCOUNT_INITIAL_BALANCE_ERROR_MESSAGE
      )
    }
  })
})
