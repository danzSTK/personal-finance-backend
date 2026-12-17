import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios'
import { API_ERROR_CODES, getApiErrorCode } from '@/shared/errors'
import { useAuthStore } from '../stores/auth.store'
import { authTabChannel } from '../utils/authTabSync'
import { createSessionRefreshCoordinator } from './sessionRefreshCoordinator'
import {
  AUTH_API_ENDPOINTS,
  AUTH_SESSION_END_REASONS,
  AUTH_WINDOW_MESSAGES,
  DEFAULT_API_BASE_URL,
} from '../constants/auth.constants'

const apiBaseUrl =
  typeof import.meta.env.VITE_API_URL === 'string'
    ? import.meta.env.VITE_API_URL
    : import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL

export const api = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isEmailVerificationRequiredError = (error: AxiosError): boolean =>
  error.response?.status === 403 &&
  isRecord(error.response.data) &&
  error.response.data.code === API_ERROR_CODES.emailVerificationRequired

const dispatchEmailVerificationRequired = () => {
  if (typeof window === 'undefined') {
    return
  }

  window.dispatchEvent(
    new CustomEvent(AUTH_WINDOW_MESSAGES.emailVerificationRequired)
  )
}

const refreshHeaders = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
}

const sessionRefreshCoordinator = createSessionRefreshCoordinator({
  locks:
    typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks
      : null,
  channel: authTabChannel,
  // Sem timeout no cliente: abortar um refresh que o servidor já rotacionou
  // deixaria o navegador com o token antigo e o próximo refresh seria replay.
  performRefresh: async () => {
    await axios.post(
      `${apiBaseUrl}${AUTH_API_ENDPOINTS.refresh}`,
      {},
      { withCredentials: true, headers: refreshHeaders }
    )
  },
})

// Single-flight por aba; a exclusão entre abas fica com o coordenador.
let inFlightRefresh: Promise<void> | null = null

const refreshSessionOnce = (sentAtGeneration: number): Promise<void> => {
  inFlightRefresh ??= sessionRefreshCoordinator
    .refreshSession(sentAtGeneration)
    .finally(() => {
      inFlightRefresh = null
    })

  return inFlightRefresh
}

const readSentGeneration = (config: InternalAxiosRequestConfig): number =>
  '_authGeneration' in config && typeof config._authGeneration === 'number'
    ? config._authGeneration
    : sessionRefreshCoordinator.getGeneration()

const wasRetried = (config: InternalAxiosRequestConfig): boolean =>
  '_retry' in config && config._retry === true

api.interceptors.request.use((config) =>
  Object.assign(config, {
    _authGeneration: sessionRefreshCoordinator.getGeneration(),
  })
)

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config

    if (isEmailVerificationRequiredError(error)) {
      dispatchEmailVerificationRequired()
      return Promise.reject(error)
    }

    if (
      !originalRequest ||
      error.response?.status !== 401 ||
      wasRetried(originalRequest)
    ) {
      return Promise.reject(error)
    }

    try {
      await refreshSessionOnce(readSentGeneration(originalRequest))
    } catch (refreshError) {
      // Só um 401 do refresh prova que a sessão acabou; falhas transitórias
      // (rede, 5xx, 429) mantêm a sessão e não derrubam as outras abas.
      if (
        axios.isAxiosError(refreshError) &&
        refreshError.response?.status === 401
      ) {
        useAuthStore
          .getState()
          .logout(
            getApiErrorCode(refreshError) ===
              API_ERROR_CODES.potentialSessionHijacking
              ? AUTH_SESSION_END_REASONS.security
              : undefined
          )
      }

      return Promise.reject(refreshError)
    }

    return api(Object.assign(originalRequest, { _retry: true }))
  }
)
