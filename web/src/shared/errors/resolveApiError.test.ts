import { describe, expect, it } from 'vitest'
import { formatCurrencyFromCents } from '@/shared/utils/formatters'
import { API_ERROR_CODES } from './apiErrorCodes'
import {
  isKnownApiErrorCode,
  isPlatformServiceUnavailableError,
} from './parseApiError'
import { resolveApiError } from './resolveApiError'

const makeApiError = (
  code: string,
  statusCode: number,
  details: Record<string, unknown> | null = null
) => ({
  isAxiosError: true,
  response: {
    status: statusCode,
    data: {
      statusCode,
      code,
      message: 'mensagem técnica que não pode vazar',
      path: '/transactions/technical-id',
      timestamp: '2026-07-22T12:00:00.000Z',
      details,
    },
  },
})

describe('resolveApiError em transactions', () => {
  it.each([
    API_ERROR_CODES.invalidTransaction,
    API_ERROR_CODES.transactionAccountUnavailable,
    API_ERROR_CODES.transactionNotFound,
    API_ERROR_CODES.transactionUpdateEmpty,
    API_ERROR_CODES.transactionAlreadyEffective,
  ])('resolve %s com copy segura e recuperação conhecida', (code) => {
    const error = resolveApiError(
      makeApiError(
        code,
        code === API_ERROR_CODES.transactionNotFound ? 404 : 409
      ),
      'transactions.confirm'
    )

    expect(error.code).toBe(code)
    expect(error.title).not.toContain('técnica')
    expect(error.description).not.toContain('/transactions/')
    expect(['retry', 'correct-fields', 'choose-target', 'none']).toContain(
      error.recovery
    )
  })

  it('preserva os field errors documentados sem expor a mensagem bruta', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.validation, 400, {
        fields: [
          { field: 'amountCents', messages: ['Informe um valor válido.'] },
          {
            field: 'destinationAccountId',
            messages: ['Escolha outra conta.'],
          },
        ],
      }),
      'transactions.create'
    )

    expect(error.fieldErrors).toEqual([
      { field: 'amountCents', messages: ['Informe um valor válido.'] },
      {
        field: 'destinationAccountId',
        messages: ['Escolha outra conta.'],
      },
    ])
    expect(error.description).not.toContain('mensagem técnica')
  })

  it('trata rede, unknown, 401 e 5xx com mensagens acionáveis seguras', () => {
    const network = resolveApiError(
      { isAxiosError: true, message: 'ECONNREFUSED technical' },
      'transactions.create'
    )
    const unknown = resolveApiError(
      new Error('database technical failure'),
      'transactions.create'
    )
    const unauthorized = resolveApiError(
      makeApiError('UNKNOWN_AUTH_CODE', 401),
      'transactions.create'
    )
    const server = resolveApiError(
      makeApiError('UNKNOWN_SERVER_CODE', 503),
      'transactions.create'
    )

    expect(network.isNetworkError).toBe(true)
    expect(network.recovery).toBe('retry')
    expect(unknown.description).not.toContain('database')
    expect(unauthorized.recovery).toBe('sign-in')
    expect(server.recovery).toBe('retry')
    expect(server.description).not.toContain('technical')
  })

  it('resolve EMAIL_VERIFICATION_STATE_UNAVAILABLE de forma segura', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.emailVerificationStateUnavailable, 503),
      'auth.email-verification.resend'
    )

    expect(error.code).toBe(API_ERROR_CODES.emailVerificationStateUnavailable)
    expect(error.title).toBe('Serviço indisponível no momento')
    expect(error.recovery).toBe('retry')
  })

  it.each([
    API_ERROR_CODES.accountTemplateNotFound,
    API_ERROR_CODES.accountTemplateInputConflict,
    API_ERROR_CODES.invalidAccountTemplate,
  ])('resolve %s sem expor detalhes técnicos', (code) => {
    const error = resolveApiError(
      makeApiError(
        code,
        code === API_ERROR_CODES.accountTemplateNotFound ? 404 : 400
      ),
      'accounts.create'
    )

    expect(error.title).not.toContain('técnica')
    expect(error.description).not.toContain('/transactions/')
    expect(['choose-target', 'correct-fields']).toContain(error.recovery)
  })
})

describe('resolveApiError em transactions.balance-adjustment', () => {
  it('resolve BALANCE_ADJUSTMENT_NO_DIFFERENCE (409) com copy segura e recovery correct-fields', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.balanceAdjustmentNoDifference, 409),
      'transactions.balance-adjustment'
    )

    expect(error.code).toBe(API_ERROR_CODES.balanceAdjustmentNoDifference)
    expect(error.title).toBe('O saldo já está atualizado')
    expect(error.description).not.toContain('técnica')
    expect(error.recovery).toBe('correct-fields')
  })

  it('usa copy contextualizada para TRANSACTION_CATEGORY_UNAVAILABLE em transactions.balance-adjustment', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.transactionCategoryUnavailable, 409),
      'transactions.balance-adjustment'
    )

    expect(error.title).toBe('Não foi possível registrar o reajuste')
    expect(error.description).not.toContain('Escolha uma categoria')
    expect(error.recovery).toBe('retry')
  })

  it.each([
    {
      code: API_ERROR_CODES.transactionAccountUnavailable,
      status: 409,
      expectedRecovery: 'correct-fields',
    },
    {
      code: API_ERROR_CODES.invalidTransaction,
      status: 400,
      expectedRecovery: 'correct-fields',
    },
    {
      code: API_ERROR_CODES.validation,
      status: 400,
      expectedRecovery: 'correct-fields',
    },
  ])(
    'resolve %s no contexto de reajuste',
    ({ code, status, expectedRecovery }) => {
      const error = resolveApiError(
        makeApiError(code, status),
        'transactions.balance-adjustment'
      )

      expect(error.code).toBe(code)
      expect(error.recovery).toBe(expectedRecovery)
      expect(error.title).not.toContain('técnica')
    }
  )

  it('resolve erro de rede, 500 e fallback de contexto em transactions.balance-adjustment', () => {
    const network = resolveApiError(
      { isAxiosError: true, message: 'Network Error' },
      'transactions.balance-adjustment'
    )
    const server = resolveApiError(
      makeApiError('INTERNAL_SERVER_ERROR', 500),
      'transactions.balance-adjustment'
    )
    const fallback = resolveApiError(
      makeApiError('UNKNOWN_ADJUSTMENT_CODE', 422),
      'transactions.balance-adjustment'
    )

    expect(network.isNetworkError).toBe(true)
    expect(network.recovery).toBe('retry')
    expect(server.title).toBe('Serviço indisponível no momento')
    expect(server.recovery).toBe('retry')
    expect(fallback.title).toBe('Não foi possível aplicar o reajuste')
    expect(fallback.recovery).toBe('retry')
  })
})

describe('resolveApiError em fiscal-notes', () => {
  it.each([
    {
      code: API_ERROR_CODES.fiscalNoteInvalidInput,
      status: 400,
      expectedRecovery: 'correct-fields',
    },
    {
      code: API_ERROR_CODES.invalidFiscalNote,
      status: 400,
      expectedRecovery: 'none',
    },
    {
      code: API_ERROR_CODES.fiscalNoteNotFound,
      status: 404,
      expectedRecovery: 'none',
    },
    {
      code: API_ERROR_CODES.fiscalNoteSefazNotFound,
      status: 404,
      expectedRecovery: 'correct-fields',
    },
    {
      code: API_ERROR_CODES.fiscalNoteAlreadyImported,
      status: 409,
      expectedRecovery: 'none',
    },
    {
      code: API_ERROR_CODES.transactionAlreadyHasFiscalNote,
      status: 409,
      expectedRecovery: 'none',
    },
    {
      code: API_ERROR_CODES.transactionTypeDoesNotSupportFiscalNote,
      status: 409,
      expectedRecovery: 'none',
    },
    {
      code: API_ERROR_CODES.fiscalNoteUnsupportedUf,
      status: 422,
      expectedRecovery: 'none',
    },
    {
      code: API_ERROR_CODES.fiscalNoteHomologationNotAllowed,
      status: 422,
      expectedRecovery: 'none',
    },
    {
      code: API_ERROR_CODES.fiscalNoteCancelledOrDenied,
      status: 422,
      expectedRecovery: 'none',
    },
    {
      code: API_ERROR_CODES.fiscalNoteRateLimitExceeded,
      status: 429,
      expectedRecovery: 'retry',
    },
    {
      code: API_ERROR_CODES.fiscalNoteParseFailed,
      status: 502,
      expectedRecovery: 'retry',
    },
    {
      code: API_ERROR_CODES.fiscalNoteResponseTooLarge,
      status: 502,
      expectedRecovery: 'retry',
    },
    {
      code: API_ERROR_CODES.sefazTemporarilyUnavailable,
      status: 503,
      expectedRecovery: 'retry',
    },
    {
      code: API_ERROR_CODES.sefazTimeout,
      status: 504,
      expectedRecovery: 'retry',
    },
  ])(
    'resolve %s com copy segura e recovery esperado',
    ({ code, status, expectedRecovery }) => {
      const error = resolveApiError(
        makeApiError(code, status),
        'fiscal-notes.preview'
      )

      expect(error.code).toBe(code)
      expect(error.statusCode).toBe(status)
      expect(error.recovery).toBe(expectedRecovery)
      expect(error.title.length).toBeGreaterThan(0)
      expect(error.description).not.toContain('técnica')
      expect(error.description).not.toContain('/transactions/')
    }
  )

  it('inclui retryAfterSeconds na descrição de FISCAL_NOTE_RATE_LIMIT_EXCEEDED e SEFAZ_TEMPORARILY_UNAVAILABLE', () => {
    const rateLimited = resolveApiError(
      makeApiError(API_ERROR_CODES.fiscalNoteRateLimitExceeded, 429, {
        retryAfterSeconds: 45,
      }),
      'fiscal-notes.preview'
    )
    const unavailable = resolveApiError(
      makeApiError(API_ERROR_CODES.sefazTemporarilyUnavailable, 503, {
        retryAfterSeconds: 1,
      }),
      'fiscal-notes.import'
    )

    expect(rateLimited.retryAfterSeconds).toBe(45)
    expect(rateLimited.description).toContain('45 segundos')
    expect(rateLimited.recovery).toBe('retry')

    expect(unavailable.retryAfterSeconds).toBe(1)
    expect(unavailable.description).toContain('1 segundo')
    expect(unavailable.recovery).toBe('retry')
  })

  it('resolve FISCAL_NOTE_UNSUPPORTED_UF com copy multi-UF sem citar apenas Ceará', () => {
    const unsupportedUf = resolveApiError(
      makeApiError(API_ERROR_CODES.fiscalNoteUnsupportedUf, 422),
      'fiscal-notes.preview'
    )

    expect(unsupportedUf.code).toBe(API_ERROR_CODES.fiscalNoteUnsupportedUf)
    expect(unsupportedUf.statusCode).toBe(422)
    expect(unsupportedUf.title).toBe('Estado ainda não suportado')
    expect(unsupportedUf.description).toBe(
      'A leitura automática de NFC-e para o estado desta nota fiscal ainda não está disponível.'
    )
    expect(unsupportedUf.description).not.toContain('Ceará')
    expect(unsupportedUf.recovery).toBe('none')
  })

  it('resolve SEFAZ_TEMPORARILY_UNAVAILABLE sem retryAfterSeconds com fallback genérico e retry', () => {
    const unavailableWithoutRetry = resolveApiError(
      makeApiError(API_ERROR_CODES.sefazTemporarilyUnavailable, 503),
      'fiscal-notes.preview'
    )

    expect(unavailableWithoutRetry.code).toBe(
      API_ERROR_CODES.sefazTemporarilyUnavailable
    )
    expect(unavailableWithoutRetry.statusCode).toBe(503)
    expect(unavailableWithoutRetry.retryAfterSeconds).toBeNull()
    expect(unavailableWithoutRetry.title).toBe(
      'SEFAZ temporariamente indisponível'
    )
    expect(unavailableWithoutRetry.description).toBe(
      'Não foi possível consultar a SEFAZ agora. Tente novamente em instantes.'
    )
    expect(unavailableWithoutRetry.recovery).toBe('retry')
  })

  it('explica TRANSACTION_TYPE_DOES_NOT_SUPPORT_FISCAL_NOTE no vínculo de NFC-e', () => {
    const linkError = resolveApiError(
      makeApiError(
        API_ERROR_CODES.transactionTypeDoesNotSupportFiscalNote,
        409
      ),
      'fiscal-notes.link'
    )

    expect(linkError.description).toContain('despesa')
  })

  it('contextualiza FISCAL_NOTE_INVALID_INPUT para fiscal-notes.list sem afetar preview/import/link', () => {
    const listError = resolveApiError(
      makeApiError(API_ERROR_CODES.fiscalNoteInvalidInput, 400),
      'fiscal-notes.list'
    )
    const previewError = resolveApiError(
      makeApiError(API_ERROR_CODES.fiscalNoteInvalidInput, 400),
      'fiscal-notes.preview'
    )
    const importError = resolveApiError(
      makeApiError(API_ERROR_CODES.fiscalNoteInvalidInput, 400),
      'fiscal-notes.import'
    )
    const linkError = resolveApiError(
      makeApiError(API_ERROR_CODES.fiscalNoteInvalidInput, 400),
      'fiscal-notes.link'
    )

    expect(listError.code).toBe(API_ERROR_CODES.fiscalNoteInvalidInput)
    expect(listError.statusCode).toBe(400)
    expect(listError.title).toBe('Filtros inválidos')
    expect(listError.description).toContain('filtros de data, valor ou CNPJ')
    expect(listError.recovery).toBe('correct-fields')

    expect(previewError.title).toBe('Código da NFC-e inválido')
    expect(importError.title).toBe('Código da NFC-e inválido')
    expect(linkError.title).toBe('Código da NFC-e inválido')
  })

  it('resolve erro de rede e 500 em fiscal-notes.list com retry seguro', () => {
    const network = resolveApiError(
      { isAxiosError: true, message: 'ECONNREFUSED technical' },
      'fiscal-notes.list'
    )
    const server = resolveApiError(
      makeApiError('INTERNAL_SERVER_ERROR', 500),
      'fiscal-notes.list'
    )

    expect(network.isNetworkError).toBe(true)
    expect(network.recovery).toBe('retry')
    expect(server.title).toBe('Serviço indisponível no momento')
    expect(server.recovery).toBe('retry')
    expect(server.description).not.toContain('técnica')
  })

  it.each([
    'fiscal-notes.preview',
    'fiscal-notes.import',
    'fiscal-notes.link',
    'fiscal-notes.list',
    'fiscal-notes.get',
    'fiscal-notes.unlink',
  ] as const)('aplica fallback seguro para o contexto %s', (context) => {
    const error = resolveApiError(
      makeApiError('UNKNOWN_FISCAL_NOTE_ERROR', 422),
      context
    )

    expect(error.recovery).toBe('retry')
    expect(error.title.length).toBeGreaterThan(0)
    expect(error.description).not.toContain('técnica')
  })
})

describe('resolveApiError em user.changelog.seen', () => {
  it('resolve USER_NOT_FOUND, erro de rede e fallback sem expor detalhes técnicos', () => {
    const userNotFound = resolveApiError(
      makeApiError(API_ERROR_CODES.userNotFound, 404),
      'user.changelog.seen'
    )
    const network = resolveApiError(
      { isAxiosError: true, message: 'ECONNREFUSED' },
      'user.changelog.seen'
    )
    const fallback = resolveApiError(
      makeApiError('UNKNOWN_CHANGELOG_CODE', 422),
      'user.changelog.seen'
    )

    expect(userNotFound.code).toBe(API_ERROR_CODES.userNotFound)
    expect(userNotFound.recovery).toBe('sign-in')
    expect(network.isNetworkError).toBe(true)
    expect(network.recovery).toBe('retry')
    expect(fallback.title).toBe(
      'Não foi possível sincronizar suas notificações'
    )
    expect(fallback.recovery).toBe('retry')
    expect(fallback.description).not.toContain('técnica')
  })
})

describe('resolveApiError em categories (subcategorias)', () => {
  it.each([
    {
      code: API_ERROR_CODES.categoryParentNotFound,
      status: 404,
      context: 'categories.create' as const,
      expectedTitle: 'Categoria principal indisponível',
      expectedDescription:
        'A categoria principal escolhida não existe mais ou não pode receber subcategorias. Escolha outra opção.',
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.categoryParentArchived,
      status: 409,
      context: 'categories.unarchive' as const,
      expectedTitle: 'Categoria principal arquivada',
      expectedDescription:
        'Restaure a categoria principal antes de criar, mover ou restaurar uma subcategoria nela.',
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.categoryParentTypeMismatch,
      status: 409,
      context: 'categories.create' as const,
      expectedTitle: 'Tipo incompatível com a categoria principal',
      expectedDescription:
        'Escolha uma categoria principal do mesmo tipo (receita ou despesa).',
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.categoryHierarchyDepthExceeded,
      status: 409,
      context: 'categories.update' as const,
      expectedTitle: 'Limite de níveis atingido',
      expectedDescription:
        'Subcategorias aceitam apenas 2 níveis. Escolha uma categoria principal ou mova/remova subcategorias vinculadas (inclusive arquivadas) antes de rebaixar esta categoria.',
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.categoryHasActiveSubcategories,
      status: 409,
      context: 'categories.archive' as const,
      expectedTitle: 'Existem subcategorias ativas',
      expectedDescription:
        'Arquive ou mova todas as subcategorias ativas antes de arquivar esta categoria principal.',
      expectedRecovery: 'none' as const,
    },
    {
      code: API_ERROR_CODES.categoryHasSubcategories,
      status: 409,
      context: 'categories.delete' as const,
      expectedTitle: 'Esta categoria possui subcategorias',
      expectedDescription:
        'Mova ou exclua todas as subcategorias vinculadas (ativas e arquivadas) antes de excluir esta categoria principal.',
      expectedRecovery: 'none' as const,
    },
  ])(
    'resolve $code com copy acionável e sem vazar mensagem bruta',
    ({
      code,
      status,
      context,
      expectedTitle,
      expectedDescription,
      expectedRecovery,
    }) => {
      expect(isKnownApiErrorCode(code)).toBe(true)

      const error = resolveApiError(makeApiError(code, status), context)

      expect(error.code).toBe(code)
      expect(error.statusCode).toBe(status)
      expect(error.title).toBe(expectedTitle)
      expect(error.description).toBe(expectedDescription)
      expect(error.recovery).toBe(expectedRecovery)
      expect(error.title).not.toContain('técnica')
      expect(error.description).not.toContain('técnica')
      expect(error.description).not.toContain('/transactions/')
      expect(error.description).not.toContain(code)
    }
  )

  it('trata rede, 500 e fallback seguro nos contextos de categorias', () => {
    const network = resolveApiError(
      { isAxiosError: true, message: 'ECONNREFUSED technical' },
      'categories.update'
    )
    const server = resolveApiError(
      makeApiError(API_ERROR_CODES.internalServer, 500),
      'categories.archive'
    )
    const fallback = resolveApiError(
      makeApiError('UNKNOWN_CATEGORY_ERROR', 422),
      'categories.merge-delete'
    )

    expect(network.isNetworkError).toBe(true)
    expect(network.recovery).toBe('retry')
    expect(server.title).toBe('Serviço indisponível no momento')
    expect(server.recovery).toBe('retry')
    expect(server.description).not.toContain('técnica')
    expect(fallback.title).toBe(
      'Não foi possível mover os lançamentos e excluir a categoria'
    )
    expect(fallback.recovery).toBe('retry')
    expect(fallback.description).not.toContain('técnica')
  })
})

describe('resolveApiError em budgets e ciclo de vida categories <-> budgets', () => {
  const makeEnglishBackendError = (
    code: string,
    statusCode: number,
    details: Record<string, unknown> | null = null
  ) => ({
    isAxiosError: true,
    response: {
      status: statusCode,
      data: {
        statusCode,
        code,
        message: 'Raw English backend error message that must never leak',
        path: '/budgets/internal-uuid',
        timestamp: '2026-12-08T12:00:00.000Z',
        details,
      },
    },
  })

  it.each([
    {
      code: API_ERROR_CODES.invalidBudget,
      status: 400,
      context: 'budgets.create' as const,
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.budgetCopySameMonth,
      status: 400,
      context: 'budgets.copy' as const,
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.budgetNotFound,
      status: 404,
      context: 'budgets.update' as const,
      expectedRecovery: 'retry' as const,
    },
    {
      code: API_ERROR_CODES.budgetCategoryNotFound,
      status: 404,
      context: 'budgets.create' as const,
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.budgetAlreadyExists,
      status: 409,
      context: 'budgets.create' as const,
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.budgetCategoryIneligible,
      status: 409,
      context: 'budgets.create' as const,
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.budgetCategoryArchived,
      status: 409,
      context: 'budgets.create' as const,
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.budgetParentLimitExceeded,
      status: 409,
      context: 'budgets.create' as const,
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.budgetLimitBelowSubcategoriesSum,
      status: 409,
      context: 'budgets.update' as const,
      expectedRecovery: 'correct-fields' as const,
    },
    {
      code: API_ERROR_CODES.categoryHasBudgets,
      status: 409,
      context: 'categories.delete' as const,
      expectedRecovery: 'choose-target' as const,
    },
    {
      code: API_ERROR_CODES.categoryMergeBudgetConflict,
      status: 409,
      context: 'categories.merge-delete' as const,
      expectedRecovery: 'choose-target' as const,
    },
    {
      code: API_ERROR_CODES.categoryMergeBudgetLimitExceeded,
      status: 409,
      context: 'categories.merge-delete' as const,
      expectedRecovery: 'choose-target' as const,
    },
    {
      code: API_ERROR_CODES.categoryMoveBudgetLimitExceeded,
      status: 409,
      context: 'categories.update' as const,
      expectedRecovery: 'correct-fields' as const,
    },
  ])(
    'resolve $code sem details (null e {}) com copy segura em português sem vazar mensagem em inglês',
    ({ code, status, context, expectedRecovery }) => {
      expect(isKnownApiErrorCode(code)).toBe(true)

      for (const details of [null, {}]) {
        const error = resolveApiError(
          makeEnglishBackendError(code, status, details),
          context
        )

        expect(error.code).toBe(code)
        expect(error.statusCode).toBe(status)
        expect(error.recovery).toBe(expectedRecovery)
        expect(error.title.length).toBeGreaterThan(0)
        expect(error.description.length).toBeGreaterThan(0)
        expect(error.title).not.toContain('Raw English')
        expect(error.description).not.toContain('Raw English')
        expect(error.description).not.toContain('/budgets/')
        expect(error.description).not.toContain(code)
      }
    }
  )

  it('enriquece BUDGET_PARENT_LIMIT_EXCEEDED com availableForChildrenCents e parentLimitCents', () => {
    const withBoth = resolveApiError(
      makeEnglishBackendError(API_ERROR_CODES.budgetParentLimitExceeded, 409, {
        parentLimitCents: 50000,
        currentChildrenSumCents: 35000,
        availableForChildrenCents: 15000,
      }),
      'budgets.create'
    )
    const withAvailableOnly = resolveApiError(
      makeEnglishBackendError(API_ERROR_CODES.budgetParentLimitExceeded, 409, {
        availableForChildrenCents: 0,
      }),
      'budgets.create'
    )
    const withParentOnly = resolveApiError(
      makeEnglishBackendError(API_ERROR_CODES.budgetParentLimitExceeded, 409, {
        parentLimitCents: 50000,
      }),
      'budgets.create'
    )
    const withInvalidDetails = resolveApiError(
      makeEnglishBackendError(API_ERROR_CODES.budgetParentLimitExceeded, 409, {
        availableForChildrenCents: '15000',
        parentLimitCents: -100,
      }),
      'budgets.create'
    )

    expect(withBoth.description).toContain(formatCurrencyFromCents(15000))
    expect(withBoth.description).toContain(formatCurrencyFromCents(50000))
    expect(withBoth.description).not.toContain('Raw English')

    expect(withAvailableOnly.description).toContain(formatCurrencyFromCents(0))
    expect(withAvailableOnly.description).not.toContain('teto de')

    expect(withParentOnly.description).toContain(formatCurrencyFromCents(50000))

    expect(withInvalidDetails.description).toBe(
      'A soma das subcategorias ultrapassaria o limite da categoria principal neste mês. Informe um valor menor ou aumente o limite da categoria principal.'
    )
  })

  it('enriquece BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM com childrenSumCents e deficitCents', () => {
    const withDeficit = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.budgetLimitBelowSubcategoriesSum,
        409,
        {
          childrenSumCents: 45000,
          deficitCents: 5000,
        }
      ),
      'budgets.update'
    )
    const withSumOnly = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.budgetLimitBelowSubcategoriesSum,
        409,
        {
          childrenSumCents: 45000,
        }
      ),
      'budgets.update'
    )
    const withInvalidDetails = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.budgetLimitBelowSubcategoriesSum,
        409,
        {
          childrenSumCents: null,
        }
      ),
      'budgets.update'
    )

    expect(withDeficit.description).toContain(formatCurrencyFromCents(45000))
    expect(withDeficit.description).toContain(formatCurrencyFromCents(5000))
    expect(withDeficit.description).not.toContain('Raw English')

    expect(withSumOnly.description).toContain(formatCurrencyFromCents(45000))
    expect(withSumOnly.description).not.toContain('faltam')

    expect(withInvalidDetails.description).toBe(
      'O limite da categoria principal não pode ser menor que a soma dos orçamentos das subcategorias neste mês. Informe um valor maior ou reduza as subcategorias antes.'
    )
  })

  it('enriquece CATEGORY_HAS_BUDGETS com contagem singular, plural e fallback seguro', () => {
    const singular = resolveApiError(
      makeEnglishBackendError(API_ERROR_CODES.categoryHasBudgets, 409, {
        budgetsCount: 1,
      }),
      'categories.delete'
    )
    const plural = resolveApiError(
      makeEnglishBackendError(API_ERROR_CODES.categoryHasBudgets, 409, {
        budgetsCount: 4,
      }),
      'categories.delete'
    )
    const invalid = resolveApiError(
      makeEnglishBackendError(API_ERROR_CODES.categoryHasBudgets, 409, {
        budgetsCount: 0,
      }),
      'categories.delete'
    )

    expect(singular.description).toContain('1 orçamento vinculado')
    expect(singular.description).toContain('Mescle-a')
    expect(singular.recovery).toBe('choose-target')

    expect(plural.description).toContain('4 orçamentos vinculados')
    expect(plural.description).toContain('Mescle-a')

    expect(invalid.description).toBe(
      'Mescle esta categoria em outra ou remova os orçamentos vinculados antes de excluí-la.'
    )
  })

  it('enriquece CATEGORY_MERGE_BUDGET_CONFLICT formatando YYYY-MM em MM/YYYY e limitando a 4 meses', () => {
    const single = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.categoryMergeBudgetConflict,
        409,
        {
          conflictingYearMonths: ['2026-12'],
        }
      ),
      'categories.merge-delete'
    )
    const capped = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.categoryMergeBudgetConflict,
        409,
        {
          conflictingYearMonths: [
            '2026-09',
            '2026-10',
            '2026-11',
            '2026-12',
            '2026-12',
            '2027-01',
            '2027-02',
            'invalid-month',
          ],
        }
      ),
      'categories.merge-delete'
    )
    const invalid = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.categoryMergeBudgetConflict,
        409,
        {
          conflictingYearMonths: ['invalid'],
        }
      ),
      'categories.merge-delete'
    )

    expect(single.description).toContain('12/2026')
    expect(single.description).not.toContain('2026-12')

    expect(capped.description).toContain(
      '09/2026, 10/2026, 11/2026, 12/2026 e mais 2'
    )
    expect(capped.description).not.toContain('01/2027')
    expect(capped.description).not.toContain('invalid-month')

    expect(invalid.description).toBe(
      'A categoria de origem e a de destino já possuem orçamentos nos mesmos meses. Escolha outro destino ou remova os orçamentos em conflito antes de mesclar.'
    )
  })

  it('enriquece CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED e CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED com meses em MM/YYYY', () => {
    const mergeSingle = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.categoryMergeBudgetLimitExceeded,
        409,
        {
          conflicts: [{ yearMonth: '2026-12' }],
        }
      ),
      'categories.merge-delete'
    )
    const mergeMany = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.categoryMergeBudgetLimitExceeded,
        409,
        {
          conflicts: [
            { yearMonth: '2026-08' },
            { yearMonth: '2026-09' },
            { yearMonth: '2026-10' },
            { yearMonth: '2026-11' },
            { yearMonth: '2026-12' },
            { yearMonth: 'bad' },
          ],
        }
      ),
      'categories.merge-delete'
    )
    const moveSingle = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.categoryMoveBudgetLimitExceeded,
        409,
        {
          conflicts: [{ yearMonth: '2026-11' }],
        }
      ),
      'categories.update'
    )
    const moveMulti = resolveApiError(
      makeEnglishBackendError(
        API_ERROR_CODES.categoryMoveBudgetLimitExceeded,
        409,
        {
          conflicts: [{ yearMonth: '2026-11' }, { yearMonth: '2026-12' }],
        }
      ),
      'categories.update'
    )

    expect(mergeSingle.description).toContain('12/2026')
    expect(mergeSingle.recovery).toBe('choose-target')
    expect(mergeMany.description).toContain(
      '08/2026, 09/2026, 10/2026, 11/2026 e mais 1'
    )
    expect(mergeMany.description).not.toContain('12/2026')

    expect(moveSingle.description).toContain('11/2026')
    expect(moveSingle.recovery).toBe('correct-fields')
    expect(moveMulti.description).toContain('11/2026, 12/2026')
  })

  it.each([
    {
      context: 'budgets.overview' as const,
      expectedTitle: 'Não foi possível carregar os orçamentos do mês',
    },
    {
      context: 'budgets.create' as const,
      expectedTitle: 'Não foi possível criar o orçamento',
    },
    {
      context: 'budgets.update' as const,
      expectedTitle: 'Não foi possível salvar as alterações do orçamento',
    },
    {
      context: 'budgets.delete' as const,
      expectedTitle: 'Não foi possível excluir este orçamento',
    },
    {
      context: 'budgets.copy' as const,
      expectedTitle: 'Não foi possível copiar os orçamentos',
    },
  ])(
    'aplica fallback seguro para o contexto $context',
    ({ context, expectedTitle }) => {
      const error = resolveApiError(
        makeEnglishBackendError('UNKNOWN_BUDGET_CODE', 422),
        context
      )

      expect(error.title).toBe(expectedTitle)
      expect(error.recovery).toBe('retry')
      expect(error.description).not.toContain('Raw English')
    }
  )
})

describe('resolveApiError em erros globais de plataforma e sessão', () => {
  it('resolve PAYLOAD_TOO_LARGE com copy genérica, sem falar de foto', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.payloadTooLarge, 413),
      'transactions.create'
    )

    expect(error.title).toBe('Conteúdo grande demais')
    expect(error.description).toBe(
      'Os dados enviados passam do limite permitido. Reduza o conteúdo e tente novamente.'
    )
    expect(error.description).not.toContain('foto')
  })

  it('mantém a copy de foto para AVATAR_FILE_TOO_LARGE', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.avatarFileTooLarge, 413),
      'user.avatar.update'
    )

    expect(error.title).toBe('Imagem muito grande')
    expect(error.description).toBe(
      'Escolha uma foto de até 5 MB para continuar.'
    )
  })

  it('resolve UNSUPPORTED_MEDIA_TYPE sem expor detalhes técnicos', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.unsupportedMediaType, 415),
      'accounts.create'
    )

    expect(error.title).toBe('Não foi possível enviar estes dados')
    expect(error.description).toBe('Atualize a página e tente novamente.')
    expect(error.recovery).toBe('retry')
  })

  it('resolve POTENTIAL_SESSION_HIJACKING com copy de segurança e recovery sign-in', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.potentialSessionHijacking, 401),
      'generic'
    )

    expect(error.title).toBe('Sua sessão foi encerrada por segurança')
    expect(error.description).toBe('Entre novamente para continuar.')
    expect(error.recovery).toBe('sign-in')
  })

  it('mantém INVALID_REFRESH_TOKEN na copy padrão de sessão encerrada', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.invalidRefreshToken, 401),
      'generic'
    )

    expect(error.title).toBe('Sua sessão terminou')
    expect(error.recovery).toBe('sign-in')
  })

  it('não pede correção de campos em VALIDATION_ERROR sem fields de listagem', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.validation, 400),
      'transactions.list'
    )

    expect(error.fieldErrors).toEqual([])
    expect(error.title).toBe('Não foi possível carregar as transações')
    expect(error.recovery).toBe('retry')
  })

  it('explica o link incompleto em VALIDATION_ERROR da confirmação de email', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.validation, 400, {
        fields: [{ field: 'token', messages: ['token must be longer'] }],
      }),
      'auth.email-verification.confirm'
    )

    expect(error.title).toBe('Este link está incompleto')
    expect(error.description).toBe(
      'Abra o link inteiro que está no e-mail de confirmação ou peça um novo e-mail.'
    )
    expect(error.recovery).toBe('sign-in')
  })

  it.each(['auth.email-verification.resend', 'auth.sign-up', 'generic'] as const)(
    'mantém a copy de campos em VALIDATION_ERROR no contexto %s',
    (context) => {
      const error = resolveApiError(
        makeApiError(API_ERROR_CODES.validation, 400),
        context
      )

      expect(error.title).toBe('Confira os dados informados')
      expect(error.recovery).toBe('correct-fields')
    }
  )

  it('mantém a copy de campos em VALIDATION_ERROR sem fields de formulário', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.validation, 400),
      'transactions.create'
    )

    expect(error.recovery).toBe('correct-fields')
  })

  it('resolve DATABASE_UNAVAILABLE (503) com Retry-After e copy segura sem detalhes técnicos', () => {
    expect(isKnownApiErrorCode(API_ERROR_CODES.databaseUnavailable)).toBe(true)

    const error = resolveApiError(
      {
        isAxiosError: true,
        response: {
          status: 503,
          headers: { 'retry-after': '5' },
          data: {
            statusCode: 503,
            code: API_ERROR_CODES.databaseUnavailable,
            message:
              'Service temporarily unavailable. PostgreSQL connection refused.',
            path: '/budgets',
            timestamp: '2026-12-16T12:00:00.000Z',
            details: null,
          },
        },
      },
      'budgets.overview'
    )

    expect(error.code).toBe(API_ERROR_CODES.databaseUnavailable)
    expect(error.statusCode).toBe(503)
    expect(error.title).toBe('Serviço temporariamente indisponível')
    expect(error.description).toBe(
      'Aguarde alguns instantes e tente novamente. Seus dados continuam nesta tela.'
    )
    expect(error.recovery).toBe('retry')
    expect(error.retryAfterSeconds).toBe(5)

    const renderedCopy = `${error.title} ${error.description}`
    expect(renderedCopy).not.toContain('503')
    expect(renderedCopy).not.toContain('DATABASE_UNAVAILABLE')
    expect(renderedCopy).not.toContain('PostgreSQL')
    expect(renderedCopy.toLowerCase()).not.toContain('banco')
    expect(renderedCopy).not.toContain('Service temporarily unavailable')
  })

  it('resolve SERVICE_UNAVAILABLE (503) e fallback de status 503 desconhecido', () => {
    expect(isKnownApiErrorCode(API_ERROR_CODES.serviceUnavailable)).toBe(true)

    const serviceUnavailableError = resolveApiError(
      makeApiError(API_ERROR_CODES.serviceUnavailable, 503),
      'accounts.list'
    )
    const unknownCode503Error = resolveApiError(
      makeApiError('UNKNOWN_503_CODE', 503),
      'accounts.list'
    )
    const raw503Error = resolveApiError(
      { isAxiosError: true, response: { status: 503, data: null } },
      'accounts.list'
    )

    for (const error of [
      serviceUnavailableError,
      unknownCode503Error,
      raw503Error,
    ]) {
      expect(error.statusCode).toBe(503)
      expect(error.title).toBe('Serviço temporariamente indisponível')
      expect(error.description).toBe(
        'Aguarde alguns instantes e tente novamente. Seus dados continuam nesta tela.'
      )
      expect(error.recovery).toBe('retry')
    }
  })

  it('mantém 500 INTERNAL_SERVER_ERROR com a copy original inalterada', () => {
    const error = resolveApiError(
      makeApiError(API_ERROR_CODES.internalServer, 500),
      'budgets.create'
    )

    expect(error.code).toBe(API_ERROR_CODES.internalServer)
    expect(error.statusCode).toBe(500)
    expect(error.title).toBe('Serviço indisponível no momento')
    expect(error.description).toBe(
      'Não foi possível concluir esta ação agora. Seus dados continuam nesta tela.'
    )
    expect(error.recovery).toBe('retry')
  })

  it('classifica corretamente indisponibilidade de plataforma em isPlatformServiceUnavailableError', () => {
    expect(
      isPlatformServiceUnavailableError(
        makeApiError(API_ERROR_CODES.databaseUnavailable, 503)
      )
    ).toBe(true)
    expect(
      isPlatformServiceUnavailableError(
        makeApiError(API_ERROR_CODES.serviceUnavailable, 503)
      )
    ).toBe(true)
    expect(
      isPlatformServiceUnavailableError({
        isAxiosError: true,
        response: { status: 503, data: null },
      })
    ).toBe(true)

    expect(
      isPlatformServiceUnavailableError(
        makeApiError(API_ERROR_CODES.sefazTemporarilyUnavailable, 503)
      )
    ).toBe(false)
    expect(
      isPlatformServiceUnavailableError(
        makeApiError(API_ERROR_CODES.avatarUploadFailed, 503)
      )
    ).toBe(false)
    expect(
      isPlatformServiceUnavailableError(
        makeApiError(API_ERROR_CODES.emailVerificationStateUnavailable, 503)
      )
    ).toBe(false)
    expect(
      isPlatformServiceUnavailableError(
        makeApiError(API_ERROR_CODES.passwordChangeStateUnavailable, 503)
      )
    ).toBe(false)

    expect(
      isPlatformServiceUnavailableError(
        makeApiError(API_ERROR_CODES.unauthorized, 401)
      )
    ).toBe(false)
    expect(isPlatformServiceUnavailableError(new Error('bug'))).toBe(false)
  })

  it.each([
    ['sem resposta da API', { isAxiosError: true, message: 'Network Error' }],
    ['500', makeApiError(API_ERROR_CODES.internalServer, 500)],
    [
      '502 do proxy, sem corpo da API',
      { isAxiosError: true, response: { status: 502, data: '<html></html>' } },
    ],
    ['429', { isAxiosError: true, response: { status: 429, data: null } }],
  ])('trata %s como indisponibilidade, não como fim de sessão', (_, error) => {
    expect(isPlatformServiceUnavailableError(error)).toBe(true)
  })
})

describe('resolveApiError em limites monetários (422)', () => {
  it.each([
    'transactions.create',
    'transactions.update',
    'transactions.balance-adjustment',
    'fiscal-notes.import',
  ] as const)(
    'resolve 422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED no contexto %s com recovery correct-fields sem vazar mensagem bruta',
    (context) => {
      expect(
        isKnownApiErrorCode(API_ERROR_CODES.accountAmountLimitExceeded)
      ).toBe(true)

      const error = resolveApiError(
        makeApiError(API_ERROR_CODES.accountAmountLimitExceeded, 422),
        context
      )

      expect(error.code).toBe(API_ERROR_CODES.accountAmountLimitExceeded)
      expect(error.statusCode).toBe(422)
      expect(error.title).toBe('Limite de valores da conta atingido')
      expect(error.description).toBe(
        'Esta alteração ultrapassa o volume máximo suportado para a conta. Informe um valor menor ou escolha outra conta.'
      )
      expect(error.recovery).toBe('correct-fields')

      const renderedCopy = `${error.title} ${error.description}`
      expect(renderedCopy).not.toContain('mensagem técnica')
      expect(renderedCopy).not.toContain('/transactions/')
      expect(renderedCopy).not.toContain('ACCOUNT_AMOUNT_LIMIT_EXCEEDED')
    }
  )

  it.each([
    'accounts.summary',
    'transactions.list',
    'budgets.overview',
  ] as const)(
    'resolve 422 AGGREGATE_AMOUNT_OUT_OF_RANGE no contexto %s com recovery none sem vazar mensagem bruta',
    (context) => {
      expect(
        isKnownApiErrorCode(API_ERROR_CODES.aggregateAmountOutOfRange)
      ).toBe(true)

      const error = resolveApiError(
        makeApiError(API_ERROR_CODES.aggregateAmountOutOfRange, 422),
        context
      )

      expect(error.code).toBe(API_ERROR_CODES.aggregateAmountOutOfRange)
      expect(error.statusCode).toBe(422)
      expect(error.title).toBe('Não foi possível calcular os totais')
      expect(error.description).toBe(
        'A soma dos valores excede o limite suportado para exibição. Reduza ou remova lançamentos de valor muito alto.'
      )
      expect(error.recovery).toBe('none')

      const renderedCopy = `${error.title} ${error.description}`
      expect(renderedCopy).not.toContain('mensagem técnica')
      expect(renderedCopy).not.toContain('/transactions/')
      expect(renderedCopy).not.toContain('AGGREGATE_AMOUNT_OUT_OF_RANGE')
    }
  )
})
