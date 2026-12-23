import {
  AUTH_SESSION_END_REASONS,
  AUTH_TAB_MESSAGE_TYPES,
  AUTH_TAB_SYNC,
} from '../constants/auth.constants'
import type { AuthSessionEndReason } from '../types/oauth.types'

type AuthTabMessageType =
  (typeof AUTH_TAB_MESSAGE_TYPES)[keyof typeof AUTH_TAB_MESSAGE_TYPES]

export type AuthTabMessage = {
  type: AuthTabMessageType
  /** Presente apenas em `session-ended`, quando o motivo é conhecido. */
  reason?: AuthSessionEndReason
}

export interface AuthTabChannel {
  post: (message: AuthTabMessage) => void
  subscribe: (listener: (message: AuthTabMessage) => void) => () => void
}

const AUTH_TAB_MESSAGE_TYPE_VALUES: ReadonlyArray<string> = Object.values(
  AUTH_TAB_MESSAGE_TYPES
)

const isAuthTabMessageType = (value: unknown): value is AuthTabMessageType =>
  typeof value === 'string' && AUTH_TAB_MESSAGE_TYPE_VALUES.includes(value)

const AUTH_SESSION_END_REASON_VALUES: ReadonlyArray<string> = Object.values(
  AUTH_SESSION_END_REASONS
)

const isAuthSessionEndReason = (
  value: unknown
): value is AuthSessionEndReason =>
  typeof value === 'string' && AUTH_SESSION_END_REASON_VALUES.includes(value)

export const parseAuthTabMessage = (data: unknown): AuthTabMessage | null => {
  if (typeof data !== 'object' || data === null || !('type' in data)) {
    return null
  }

  if (!isAuthTabMessageType(data.type)) {
    return null
  }

  // Motivo desconhecido é descartado; a mensagem continua válida.
  return 'reason' in data && isAuthSessionEndReason(data.reason)
    ? { type: data.type, reason: data.reason }
    : { type: data.type }
}

/**
 * Canal entre abas do mesmo navegador. `BroadcastChannel` não entrega a
 * mensagem para a própria instância emissora, então cada aba só recebe
 * eventos das demais.
 */
export const createAuthTabChannel = (): AuthTabChannel | null => {
  if (
    typeof window === 'undefined' ||
    typeof window.BroadcastChannel === 'undefined'
  ) {
    return null
  }

  const channel = new window.BroadcastChannel(AUTH_TAB_SYNC.channelName)

  return {
    post: (message) => channel.postMessage(message),
    subscribe: (listener) => {
      const handleMessage = (event: MessageEvent<unknown>) => {
        const message = parseAuthTabMessage(event.data)

        if (message) {
          listener(message)
        }
      }

      channel.addEventListener('message', handleMessage)

      return () => channel.removeEventListener('message', handleMessage)
    },
  }
}

export const authTabChannel = createAuthTabChannel()
