import { API_ERROR_CODES } from './apiErrorCodes'
import {
  getApiErrorStatus,
  isApiErrorCode,
  parseRetryAfterSeconds,
} from './parseApiError'

export const DEFAULT_SERVICE_UNAVAILABLE_RETRY_DELAY_MS = 5000
export const MAX_AUTO_RETRY_AFTER_SECONDS = 30

export const isServiceUnavailableRetryError = (error: unknown): boolean =>
  getApiErrorStatus(error) === 503 ||
  isApiErrorCode(error, API_ERROR_CODES.databaseUnavailable) ||
  isApiErrorCode(error, API_ERROR_CODES.serviceUnavailable)

export const shouldRetryApiQuery = (
  failureCount: number,
  error: unknown,
  maxRetries = 1
): boolean => {
  if (isApiErrorCode(error, API_ERROR_CODES.aggregateAmountOutOfRange)) {
    return false
  }

  if (isServiceUnavailableRetryError(error)) {
    const retryAfterSeconds = parseRetryAfterSeconds(error)

    if (
      retryAfterSeconds !== null &&
      retryAfterSeconds > MAX_AUTO_RETRY_AFTER_SECONDS
    ) {
      return false
    }

    return failureCount < 1
  }

  return failureCount < maxRetries
}

export const getApiQueryRetryDelay = (
  attemptIndex: number,
  error: unknown
): number => {
  const defaultDelayMs = Math.min(1000 * 2 ** attemptIndex, 30000)

  if (isServiceUnavailableRetryError(error)) {
    const retryAfterSeconds = parseRetryAfterSeconds(error)
    const minDelayMs =
      retryAfterSeconds !== null
        ? retryAfterSeconds * 1000
        : DEFAULT_SERVICE_UNAVAILABLE_RETRY_DELAY_MS

    return Math.max(defaultDelayMs, minDelayMs)
  }

  return defaultDelayMs
}
