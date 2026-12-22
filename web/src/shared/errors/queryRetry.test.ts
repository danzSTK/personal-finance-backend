import { describe, expect, it } from 'vitest'
import { API_ERROR_CODES } from './apiErrorCodes'
import {
  DEFAULT_SERVICE_UNAVAILABLE_RETRY_DELAY_MS,
  MAX_AUTO_RETRY_AFTER_SECONDS,
  getApiQueryRetryDelay,
  isServiceUnavailableRetryError,
  shouldRetryApiQuery,
} from './queryRetry'

const makeApiError = (
  code: string,
  statusCode: number,
  headers?: Record<string, string>,
  details: Record<string, unknown> | null = null
) => ({
  isAxiosError: true,
  response: {
    status: statusCode,
    headers,
    data: {
      statusCode,
      code,
      message: 'Service temporarily unavailable.',
      path: '/budgets',
      timestamp: '2026-12-16T12:00:00.000Z',
      details,
    },
  },
})

describe('queryRetry', () => {
  describe('isServiceUnavailableRetryError', () => {
    it('identifica 503, DATABASE_UNAVAILABLE e SERVICE_UNAVAILABLE', () => {
      expect(
        isServiceUnavailableRetryError(
          makeApiError(API_ERROR_CODES.databaseUnavailable, 503)
        )
      ).toBe(true)
      expect(
        isServiceUnavailableRetryError(
          makeApiError(API_ERROR_CODES.serviceUnavailable, 503)
        )
      ).toBe(true)
      expect(
        isServiceUnavailableRetryError({
          isAxiosError: true,
          response: { status: 503, data: null },
        })
      ).toBe(true)
      expect(
        isServiceUnavailableRetryError(
          makeApiError(API_ERROR_CODES.internalServer, 500)
        )
      ).toBe(false)
    })
  })

  describe('shouldRetryApiQuery', () => {
    it('limita 503 DATABASE_UNAVAILABLE com Retry-After: 5 a no máximo 1 retentativa automática mesmo quando maxRetries é 2', () => {
      const error = makeApiError(API_ERROR_CODES.databaseUnavailable, 503, {
        'retry-after': '5',
      })

      expect(shouldRetryApiQuery(0, error)).toBe(true)
      expect(shouldRetryApiQuery(1, error)).toBe(false)
      expect(shouldRetryApiQuery(0, error, 2)).toBe(true)
      expect(shouldRetryApiQuery(1, error, 2)).toBe(false)
    })

    it('não faz retry automático em 503 quando Retry-After excede 30 segundos', () => {
      const overLimitError = makeApiError(
        API_ERROR_CODES.databaseUnavailable,
        503,
        {
          'retry-after': String(MAX_AUTO_RETRY_AFTER_SECONDS + 1),
        }
      )
      const atLimitError = makeApiError(
        API_ERROR_CODES.databaseUnavailable,
        503,
        {
          'retry-after': String(MAX_AUTO_RETRY_AFTER_SECONDS),
        }
      )

      expect(shouldRetryApiQuery(0, overLimitError)).toBe(false)
      expect(shouldRetryApiQuery(0, overLimitError, 2)).toBe(false)
      expect(shouldRetryApiQuery(0, atLimitError)).toBe(true)
      expect(shouldRetryApiQuery(1, atLimitError)).toBe(false)
    })

    it('permite 1 retentativa automática em 503 sem header Retry-After', () => {
      const error = makeApiError(API_ERROR_CODES.databaseUnavailable, 503)

      expect(shouldRetryApiQuery(0, error)).toBe(true)
      expect(shouldRetryApiQuery(1, error)).toBe(false)
      expect(shouldRetryApiQuery(1, error, 2)).toBe(false)
    })

    it('respeita maxRetries (1 ou 2) em 500 INTERNAL_SERVER_ERROR', () => {
      const serverError = makeApiError(API_ERROR_CODES.internalServer, 500)

      expect(shouldRetryApiQuery(0, serverError, 1)).toBe(true)
      expect(shouldRetryApiQuery(1, serverError, 1)).toBe(false)

      expect(shouldRetryApiQuery(0, serverError, 2)).toBe(true)
      expect(shouldRetryApiQuery(1, serverError, 2)).toBe(true)
      expect(shouldRetryApiQuery(2, serverError, 2)).toBe(false)
    })

    it('não faz retry automático em 422 AGGREGATE_AMOUNT_OUT_OF_RANGE', () => {
      const aggregateError = makeApiError(
        API_ERROR_CODES.aggregateAmountOutOfRange,
        422
      )

      expect(shouldRetryApiQuery(0, aggregateError)).toBe(false)
      expect(shouldRetryApiQuery(0, aggregateError, 2)).toBe(false)
    })
  })

  describe('getApiQueryRetryDelay', () => {
    it('nunca retorna menos que Retry-After * 1000 em 503 com Retry-After: 5', () => {
      const error = makeApiError(API_ERROR_CODES.databaseUnavailable, 503, {
        'retry-after': '5',
      })

      expect(getApiQueryRetryDelay(0, error)).toBe(5000)
    })

    it('respeita Retry-After: 12 retornando 12000ms em 503', () => {
      const error = makeApiError(API_ERROR_CODES.databaseUnavailable, 503, {
        'Retry-After': '12',
      })

      expect(getApiQueryRetryDelay(0, error)).toBe(12000)
    })

    it('usa DEFAULT_SERVICE_UNAVAILABLE_RETRY_DELAY_MS (5000ms) em 503 sem header Retry-After', () => {
      const error = makeApiError(API_ERROR_CODES.serviceUnavailable, 503)

      expect(getApiQueryRetryDelay(0, error)).toBe(
        DEFAULT_SERVICE_UNAVAILABLE_RETRY_DELAY_MS
      )
      expect(getApiQueryRetryDelay(0, error)).toBe(5000)
    })

    it('mantém backoff exponencial padrão em 500 INTERNAL_SERVER_ERROR', () => {
      const serverError = makeApiError(API_ERROR_CODES.internalServer, 500)

      expect(getApiQueryRetryDelay(0, serverError)).toBe(1000)
      expect(getApiQueryRetryDelay(1, serverError)).toBe(2000)
    })
  })
})
