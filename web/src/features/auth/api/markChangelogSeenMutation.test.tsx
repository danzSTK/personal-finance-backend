import type { PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AUTH_API_ENDPOINTS,
  AUTH_QUERY_KEYS,
  AUTH_USER_STATUS,
} from '../constants/auth.constants'
import { useAuthStore } from '../stores/auth.store'
import type { User } from '../types'
import { api } from './auth.api'
import { useMarkChangelogSeen } from './mutations'

vi.mock('./auth.api', () => ({
  api: {
    post: vi.fn(),
  },
}))

const baseUser: User = {
  id: 'user-1',
  userName: 'danfyuser',
  email: 'user@danfy.com',
  avatarUrl: null,
  firstName: 'Danfy',
  lastName: 'User',
  status: AUTH_USER_STATUS.active,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  lastChangelogSeenAt: null,
  providers: [{ provider: 'EMAIL', linkedAt: '2026-10-01T00:00:00.000Z' }],
}

const createWrapper = (queryClient: QueryClient) => {
  return ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

describe('useMarkChangelogSeen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ user: baseUser, isAuthenticated: true })
  })

  afterEach(() => {
    useAuthStore.setState({ user: null, isAuthenticated: false })
  })

  it('envia POST /users/me/changelog-seen sem body e atualiza cache e store imediatamente', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    })
    queryClient.setQueryData(AUTH_QUERY_KEYS.user, baseUser)

    vi.mocked(api.post).mockResolvedValue({
      data: {
        object: 'user.changelog_seen',
        lastChangelogSeenAt: '2026-12-02T12:05:00.000Z',
      },
    })

    const { result } = renderHook(() => useMarkChangelogSeen(), {
      wrapper: createWrapper(queryClient),
    })

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith(AUTH_API_ENDPOINTS.markChangelogSeen)

    const cachedUser = queryClient.getQueryData<User>(AUTH_QUERY_KEYS.user)
    expect(cachedUser?.lastChangelogSeenAt).toBe('2026-12-02T12:05:00.000Z')
    expect(useAuthStore.getState().user?.lastChangelogSeenAt).toBe(
      '2026-12-02T12:05:00.000Z'
    )
  })

  it('mantém comportamento monotônico e nunca regride lastChangelogSeenAt mais recente em cache', async () => {
    const newerTimestamp = '2026-12-02T13:00:00.000Z'
    const userWithNewerSeen: User = {
      ...baseUser,
      lastChangelogSeenAt: newerTimestamp,
    }
    useAuthStore.setState({ user: userWithNewerSeen, isAuthenticated: true })

    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    })
    queryClient.setQueryData(AUTH_QUERY_KEYS.user, userWithNewerSeen)

    vi.mocked(api.post).mockResolvedValue({
      data: {
        object: 'user.changelog_seen',
        lastChangelogSeenAt: '2026-12-02T12:00:00.000Z',
      },
    })

    const { result } = renderHook(() => useMarkChangelogSeen(), {
      wrapper: createWrapper(queryClient),
    })

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(
      queryClient.getQueryData<User>(AUTH_QUERY_KEYS.user)?.lastChangelogSeenAt
    ).toBe(newerTimestamp)
    expect(useAuthStore.getState().user?.lastChangelogSeenAt).toBe(
      newerTimestamp
    )
  })

  it('rejeita payload fora do contrato sem corromper cache', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    })
    queryClient.setQueryData(AUTH_QUERY_KEYS.user, baseUser)

    vi.mocked(api.post).mockResolvedValue({
      data: { object: 'unexpected', lastChangelogSeenAt: 'invalid-date' },
    })

    const { result } = renderHook(() => useMarkChangelogSeen(), {
      wrapper: createWrapper(queryClient),
    })

    await expect(
      act(async () => result.current.mutateAsync())
    ).rejects.toThrow('Invalid mark changelog seen response')

    expect(
      queryClient.getQueryData<User>(AUTH_QUERY_KEYS.user)?.lastChangelogSeenAt
    ).toBeNull()
    expect(useAuthStore.getState().user?.lastChangelogSeenAt).toBeNull()
  })
})
