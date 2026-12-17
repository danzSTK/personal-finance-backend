import { describe, expect, it, vi } from 'vitest'
import { AUTH_TAB_MESSAGE_TYPES } from '../constants/auth.constants'
import type { AuthTabChannel, AuthTabMessage } from '../utils/authTabSync'
import {
  createSessionRefreshCoordinator,
  type SessionRefreshCoordinator,
} from './sessionRefreshCoordinator'

type LockCallback<T> = (lock: Lock | null) => Promise<T> | T

const createAbortError = () => new DOMException('Aborted', 'AbortError')

/** `navigator.locks` em memória: exclusivo, FIFO e respeitando `signal`. */
class FakeLockManager implements Pick<LockManager, 'request'> {
  private held = false
  private readonly queue: Array<() => void> = []

  request<T>(name: string, callback: LockCallback<T>): Promise<T>
  request<T>(
    name: string,
    options: LockOptions,
    callback: LockCallback<T>
  ): Promise<T>
  request<T>(
    name: string,
    optionsOrCallback: LockOptions | LockCallback<T>,
    maybeCallback?: LockCallback<T>
  ): Promise<T> {
    const options =
      typeof optionsOrCallback === 'function' ? {} : optionsOrCallback
    const callback =
      typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback
    const signal = options.signal

    if (!callback) {
      return Promise.reject(new TypeError('callback ausente'))
    }

    if (signal?.aborted) {
      return Promise.reject(createAbortError())
    }

    if (options.ifAvailable && this.held) {
      return Promise.resolve().then(() => callback(null))
    }

    return new Promise<T>((resolve, reject) => {
      const grant = () => {
        signal?.removeEventListener('abort', handleAbort)
        this.held = true

        Promise.resolve()
          .then(() => callback({ name, mode: 'exclusive' }))
          .then(resolve, reject)
          .finally(() => {
            this.held = false
            this.queue.shift()?.()
          })
      }

      const handleAbort = () => {
        const index = this.queue.indexOf(grant)

        if (index !== -1) {
          this.queue.splice(index, 1)
          reject(createAbortError())
        }
      }

      signal?.addEventListener('abort', handleAbort, { once: true })

      if (this.held) {
        this.queue.push(grant)
        return
      }

      grant()
    })
  }
}

/** Equivalente a um `BroadcastChannel`: entrega a todos, menos ao emissor. */
class FakeChannelHub {
  private readonly pending: Array<() => void> = []

  /** Com `deferred`, as mensagens só chegam em `deliverPending()`. */
  constructor(private readonly deferred = false) {}

  deliverPending() {
    this.pending.splice(0).forEach((deliver) => deliver())
  }

  private readonly listeners = new Map<
    AuthTabChannel,
    Set<(message: AuthTabMessage) => void>
  >()

  createChannel(): AuthTabChannel {
    const listeners = new Set<(message: AuthTabMessage) => void>()
    const channel: AuthTabChannel = {
      post: (message) => {
        for (const [other, otherListeners] of this.listeners) {
          if (other === channel) {
            continue
          }

          const deliver = () => {
            otherListeners.forEach((listener) => listener(message))
          }

          if (this.deferred) {
            this.pending.push(deliver)
          } else {
            queueMicrotask(deliver)
          }
        }
      },
      subscribe: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }

    this.listeners.set(channel, listeners)
    return channel
  }
}

/**
 * Servidor com cookie compartilhado (jar): o token apresentado é lido no envio,
 * validado e rotacionado no processamento, e o jar só muda quando a resposta
 * chega, como no navegador.
 */
const createFakeServer = () => {
  const jar = { token: 'rt-0' }
  let current = 'rt-0'
  let issued = 0
  const replays: string[] = []
  let refreshCalls = 0

  const refresh = async (): Promise<void> => {
    refreshCalls += 1
    const presented = jar.token

    await new Promise((resolve) => setTimeout(resolve, 0))

    if (presented !== current) {
      replays.push(presented)
    }

    issued += 1
    current = `rt-${issued}`
    jar.token = current
  }

  return { refresh, replays, getRefreshCalls: () => refreshCalls }
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

const createDeferred = () => {
  let resolve: () => void = () => {}
  let reject: (reason: Error) => void = () => {}
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

const createTabs = (
  count: number,
  options?: { withLocks?: boolean; deferredDelivery?: boolean }
) => {
  const hub = new FakeChannelHub(options?.deferredDelivery)
  const server = createFakeServer()
  const locks = options?.withLocks === false ? null : new FakeLockManager()
  const performRefresh = vi.fn(server.refresh)
  const tabs: SessionRefreshCoordinator[] = Array.from({ length: count }, () =>
    createSessionRefreshCoordinator({
      locks,
      channel: hub.createChannel(),
      performRefresh,
    })
  )

  return { hub, server, locks, performRefresh, tabs }
}

describe('createSessionRefreshCoordinator', () => {
  it('sem lock, abas concorrentes reapresentam o token rotacionado (controle do servidor falso)', async () => {
    const { server, tabs } = createTabs(3, { withLocks: false })

    await Promise.all(tabs.map((tab) => tab.refreshSession(0)))

    expect(server.getRefreshCalls()).toBe(3)
    expect(server.replays).toEqual(['rt-0', 'rt-0'])
  })

  it('com lock, três abas concorrentes na mesma geração renovam uma única vez sem replay', async () => {
    const { server, performRefresh, tabs } = createTabs(3)

    await expect(
      Promise.all(tabs.map((tab) => tab.refreshSession(0)))
    ).resolves.toHaveLength(3)
    await flush()

    expect(performRefresh).toHaveBeenCalledTimes(1)
    expect(server.replays).toEqual([])
    expect(tabs.map((tab) => tab.getGeneration())).toEqual([1, 1, 1])
  })

  it('requisição carimbada antes da renovação de outra aba resolve sem renovar', async () => {
    const { server, performRefresh, tabs } = createTabs(2)
    const [tabA, tabB] = tabs
    const staleGeneration = tabB.getGeneration()

    await tabA.refreshSession(tabA.getGeneration())
    await flush()

    await expect(tabB.refreshSession(staleGeneration)).resolves.toBeUndefined()

    expect(performRefresh).toHaveBeenCalledTimes(1)
    expect(server.replays).toEqual([])
  })

  it('requisição carimbada depois da renovação renova de novo, serializada e sem replay', async () => {
    const { server, performRefresh, tabs } = createTabs(2)
    const [tabA, tabB] = tabs

    await tabA.refreshSession(tabA.getGeneration())
    await flush()
    await tabB.refreshSession(tabB.getGeneration())
    await flush()

    expect(performRefresh).toHaveBeenCalledTimes(2)
    expect(server.replays).toEqual([])
    expect(tabs.map((tab) => tab.getGeneration())).toEqual([2, 2])
  })

  it('com o broadcast chegando só depois de o lock ser liberado, três abas ainda renovam uma única vez', async () => {
    const { server, performRefresh, tabs } = createTabs(3, {
      deferredDelivery: true,
    })

    await Promise.all(tabs.map((tab) => tab.refreshSession(0)))

    expect(performRefresh).toHaveBeenCalledTimes(1)
    expect(server.replays).toEqual([])
    // Quem esperou não incrementa a geração localmente: só o broadcast conta.
    expect(tabs.map((tab) => tab.getGeneration())).toEqual([1, 0, 0])
  })

  it('o broadcast tardio incrementa a geração das outras abas exatamente uma vez', async () => {
    const { hub, tabs } = createTabs(3, { deferredDelivery: true })

    await Promise.all(tabs.map((tab) => tab.refreshSession(0)))
    hub.deliverPending()

    expect(tabs.map((tab) => tab.getGeneration())).toEqual([1, 1, 1])
  })

  it('session-ended rejeita esperas pendentes pelo lock sem renovar e não impede renovações futuras', async () => {
    const hub = new FakeChannelHub()
    const locks = new FakeLockManager()
    const holder = createDeferred()
    const holderRefresh = vi.fn(() => holder.promise)
    const waiterRefresh = vi.fn(() => Promise.resolve())
    const tabA = createSessionRefreshCoordinator({
      locks,
      channel: hub.createChannel(),
      performRefresh: holderRefresh,
    })
    const tabB = createSessionRefreshCoordinator({
      locks,
      channel: hub.createChannel(),
      performRefresh: waiterRefresh,
    })
    const endingTab = hub.createChannel()

    const holding = tabA.refreshSession(0)
    await flush()
    const waiting = expect(tabB.refreshSession(0)).rejects.toMatchObject({
      name: 'AbortError',
    })
    await flush()

    endingTab.post({ type: AUTH_TAB_MESSAGE_TYPES.sessionEnded })
    await waiting

    expect(waiterRefresh).not.toHaveBeenCalled()

    holder.resolve()
    await holding
    await flush()

    await expect(
      tabB.refreshSession(tabB.getGeneration())
    ).resolves.toBeUndefined()
    expect(waiterRefresh).toHaveBeenCalledTimes(1)
  })

  it('sem Web Locks, uma aba renova uma vez, avisa as outras e ignora requisições já superadas', async () => {
    const { performRefresh, tabs } = createTabs(2, { withLocks: false })
    const [tabA, tabB] = tabs

    await tabA.refreshSession(0)
    await tabA.refreshSession(0)
    await flush()

    expect(performRefresh).toHaveBeenCalledTimes(1)
    expect(tabA.getGeneration()).toBe(1)
    expect(tabB.getGeneration()).toBe(1)
  })

  it('falha do performRefresh propaga, não incrementa a geração, não avisa as outras abas e libera o lock', async () => {
    const hub = new FakeChannelHub()
    const locks = new FakeLockManager()
    const failure = new Error('refresh falhou')
    const performRefresh = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(failure)
      .mockResolvedValue(undefined)
    const tabA = createSessionRefreshCoordinator({
      locks,
      channel: hub.createChannel(),
      performRefresh,
    })
    const tabB = createSessionRefreshCoordinator({
      locks,
      channel: hub.createChannel(),
      performRefresh: vi.fn(() => Promise.resolve()),
    })

    await expect(tabA.refreshSession(0)).rejects.toBe(failure)
    await flush()

    expect(tabA.getGeneration()).toBe(0)
    expect(tabB.getGeneration()).toBe(0)

    await expect(tabA.refreshSession(0)).resolves.toBeUndefined()
    expect(performRefresh).toHaveBeenCalledTimes(2)
    expect(tabA.getGeneration()).toBe(1)
  })
})
