import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthTabMessage } from '../utils/authTabSync'
import type { User } from '../types/auth.types'
import { useAuthStore } from './auth.store'
import { useSignInNoticeStore } from './signInNotice.store'

const channelMock = vi.hoisted(() => {
  const listeners = new Set<(message: AuthTabMessage) => void>()

  return {
    post: vi.fn<(message: AuthTabMessage) => void>(),
    subscribe: (listener: (message: AuthTabMessage) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    deliver: (message: AuthTabMessage) => {
      listeners.forEach((listener) => listener(message))
    },
  }
})

vi.mock('../utils/authTabSync', () => ({ authTabChannel: channelMock }))

const signedInUser: User = {
  id: 'user-1',
  userName: 'danfy',
  email: 'user@danfy.app',
  avatarUrl: null,
  firstName: null,
  lastName: null,
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  providers: [],
}

describe('useAuthStore — sincronização entre abas', () => {
  beforeEach(() => {
    channelMock.post.mockClear()
    useSignInNoticeStore.setState({ notice: null })
    useAuthStore.getState().setAuth(signedInUser)
  })

  it('logout publica session-ended para as outras abas', () => {
    useAuthStore.getState().logout()

    expect(channelMock.post).toHaveBeenCalledWith({ type: 'session-ended' })
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })

  it('logout de uma aba já deslogada não publica session-ended', () => {
    useAuthStore.getState().clearAuth()

    useAuthStore.getState().logout()

    expect(channelMock.post).not.toHaveBeenCalled()
  })

  it('session-ended recebido de outra aba limpa a sessão persistida sem republicar', () => {
    channelMock.deliver({ type: 'session-ended' })

    expect(sessionStorage.getItem('auth-storage')).toBeNull()
    expect(channelMock.post).not.toHaveBeenCalled()
  })

  it('logout por segurança define o aviso e publica o motivo', () => {
    useAuthStore.getState().logout('security')

    expect(useSignInNoticeStore.getState().notice).toBe('session-ended-security')
    expect(channelMock.post).toHaveBeenCalledWith({
      type: 'session-ended',
      reason: 'security',
    })
    expect(
      JSON.parse(sessionStorage.getItem('auth:sign-in-notice') ?? 'null')?.state
    ).toEqual({ notice: 'session-ended-security' })
  })

  it('logout comum não define aviso', () => {
    useAuthStore.getState().logout()

    expect(useSignInNoticeStore.getState().notice).toBeNull()
  })

  it('session-ended com motivo de segurança define o aviso e limpa a sessão persistida', () => {
    channelMock.deliver({ type: 'session-ended', reason: 'security' })

    expect(useSignInNoticeStore.getState().notice).toBe('session-ended-security')
    expect(
      JSON.parse(sessionStorage.getItem('auth:sign-in-notice') ?? 'null')?.state
    ).toEqual({ notice: 'session-ended-security' })
    expect(sessionStorage.getItem('auth-storage')).toBeNull()
  })

  it('session-ended sem motivo não define aviso', () => {
    channelMock.deliver({ type: 'session-ended' })

    expect(useSignInNoticeStore.getState().notice).toBeNull()
  })

  it('consumeNotice devolve o aviso uma única vez', () => {
    useSignInNoticeStore.getState().setNotice('google-oauth-failed')

    expect(useSignInNoticeStore.getState().consumeNotice()).toBe(
      'google-oauth-failed'
    )
    expect(useSignInNoticeStore.getState().consumeNotice()).toBeNull()
  })

  it('session-refreshed recebido mantém a sessão', () => {
    channelMock.deliver({ type: 'session-refreshed' })

    expect(useAuthStore.getState().isAuthenticated).toBe(true)
  })
})
