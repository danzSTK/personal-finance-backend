import axios, {
  AxiosError,
  type AxiosAdapter,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const DATA_URL = '/data'

const createHttpError = (
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown = {}
): AxiosError =>
  new AxiosError(`HTTP ${status}`, AxiosError.ERR_BAD_RESPONSE, config, null, {
    data,
    status,
    statusText: '',
    headers: {},
    config,
  })

const createDeferred = () => {
  let resolve: () => void = () => {}
  const promise = new Promise<void>((res) => {
    resolve = res
  })

  return { promise, resolve }
}

// Import dinâmico: o single-flight vive em estado de módulo, então cada teste
// precisa de um grafo de módulos novo (`vi.resetModules`).
const loadModules = async () => {
  vi.resetModules()

  const { default: freshAxios } = await import('axios')
  const { api } = await import('./auth.api')
  const { useAuthStore } = await import('../stores/auth.store')

  return { freshAxios, api, useAuthStore }
}

describe('api — renovação de sessão por 401', () => {
  let authorized: boolean
  let dataAttempts: number
  let unauthorizedResponses: number

  const installAdapter = (api: AxiosInstance) => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url !== DATA_URL) {
        throw createHttpError(config, 404)
      }

      dataAttempts += 1
      await Promise.resolve()

      if (!authorized) {
        unauthorizedResponses += 1
        throw createHttpError(config, 401)
      }

      return { data: 'ok', status: 200, statusText: 'OK', headers: {}, config }
    }

    api.defaults.adapter = adapter
  }

  beforeEach(() => {
    authorized = false
    dataAttempts = 0
    unauthorizedResponses = 0
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renova uma vez no 401 e repete a requisição original com sucesso', async () => {
    const { freshAxios, api, useAuthStore } = await loadModules()
    installAdapter(api)
    const logout = vi.fn()
    useAuthStore.setState({ logout })
    const post = vi.spyOn(freshAxios, 'post').mockImplementation(async () => {
      authorized = true
      return { data: {} }
    })

    const response = await api.get(DATA_URL)

    expect(response.data).toBe('ok')
    expect(post).toHaveBeenCalledTimes(1)
    expect(post.mock.calls[0][0]).toContain('/auth/refresh')
    expect(dataAttempts).toBe(2)
    expect(logout).not.toHaveBeenCalled()
  })

  it('401 concorrentes na mesma aba disparam um único refresh e todos são repetidos', async () => {
    const { freshAxios, api } = await loadModules()
    installAdapter(api)
    const gate = createDeferred()
    const post = vi.spyOn(freshAxios, 'post').mockImplementation(async () => {
      await gate.promise
      authorized = true
      return { data: {} }
    })

    const requests = Promise.all([
      api.get(DATA_URL),
      api.get(DATA_URL),
      api.get(DATA_URL),
    ])

    await vi.waitFor(() => expect(unauthorizedResponses).toBe(3))
    gate.resolve()
    const responses = await requests

    expect(responses.map((response) => response.data)).toEqual([
      'ok',
      'ok',
      'ok',
    ])
    expect(post).toHaveBeenCalledTimes(1)
    expect(dataAttempts).toBe(6)
  })

  it('refresh com 401 derruba a sessão e rejeita a requisição', async () => {
    const { freshAxios, api, useAuthStore } = await loadModules()
    installAdapter(api)
    const logout = vi.fn()
    useAuthStore.setState({ logout })
    const refreshError = createHttpError(
      { headers: new axios.AxiosHeaders() },
      401
    )
    vi.spyOn(freshAxios, 'post').mockRejectedValue(refreshError)

    await expect(api.get(DATA_URL)).rejects.toBe(refreshError)

    expect(logout).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['POTENTIAL_SESSION_HIJACKING', 'security'],
    ['INVALID_REFRESH_TOKEN', undefined],
  ])('refresh 401 com %s chama logout com motivo %s', async (code, reason) => {
    const { freshAxios, api, useAuthStore } = await loadModules()
    installAdapter(api)
    const logout = vi.fn()
    useAuthStore.setState({ logout })
    const refreshError = createHttpError(
      { headers: new axios.AxiosHeaders() },
      401,
      {
        statusCode: 401,
        code,
        message: 'Unauthorized',
        path: '/auth/refresh',
        timestamp: '2026-01-01T00:00:00.000Z',
      }
    )
    vi.spyOn(freshAxios, 'post').mockRejectedValue(refreshError)

    await expect(api.get(DATA_URL)).rejects.toBe(refreshError)

    expect(logout).toHaveBeenCalledTimes(1)
    expect(logout).toHaveBeenCalledWith(reason)
  })

  it.each([
    ['erro de rede', undefined],
    ['HTTP 500', 500],
    ['HTTP 503', 503],
    ['HTTP 429', 429],
  ])(
    'refresh com %s rejeita a requisição, mantém a sessão e não faz logout',
    async (_label, status) => {
      const { freshAxios, api, useAuthStore } = await loadModules()
      installAdapter(api)
      const logout = vi.fn()
      useAuthStore.setState({ logout })
      const config = { headers: new axios.AxiosHeaders() }
      const refreshError =
        status === undefined
          ? new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
          : createHttpError(config, status)
      vi.spyOn(freshAxios, 'post').mockRejectedValue(refreshError)

      await expect(api.get(DATA_URL)).rejects.toBe(refreshError)

      expect(logout).not.toHaveBeenCalled()
    }
  )

  it('refresh com 503 DATABASE_UNAVAILABLE e Retry-After propaga o erro 503 e não chama logout', async () => {
    const { freshAxios, api, useAuthStore } = await loadModules()
    installAdapter(api)
    const logout = vi.fn()
    useAuthStore.setState({ logout })
    const config = { headers: new axios.AxiosHeaders() }
    const refreshError = new AxiosError(
      'HTTP 503',
      AxiosError.ERR_BAD_RESPONSE,
      config,
      null,
      {
        data: {
          statusCode: 503,
          code: 'DATABASE_UNAVAILABLE',
          message: 'Service temporarily unavailable.',
          path: '/auth/refresh',
          timestamp: '2026-12-16T12:00:00.000Z',
          details: null,
        },
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'retry-after': '5' },
        config,
      }
    )
    vi.spyOn(freshAxios, 'post').mockRejectedValue(refreshError)

    await expect(api.get(DATA_URL)).rejects.toBe(refreshError)

    expect(logout).not.toHaveBeenCalled()
  })

  it('requisição repetida que volta 401 não dispara novo refresh', async () => {
    const { freshAxios, api, useAuthStore } = await loadModules()
    installAdapter(api)
    const logout = vi.fn()
    useAuthStore.setState({ logout })
    const post = vi.spyOn(freshAxios, 'post').mockResolvedValue({ data: {} })

    await expect(api.get(DATA_URL)).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(post).toHaveBeenCalledTimes(1)
    expect(dataAttempts).toBe(2)
    expect(logout).not.toHaveBeenCalled()
  })
})
