import {
  AUTH_TAB_MESSAGE_TYPES,
  AUTH_TAB_SYNC,
} from '../constants/auth.constants'
import type { AuthTabChannel } from '../utils/authTabSync'

interface SessionRefreshCoordinatorOptions {
  /** `navigator.locks`; `null` em contextos não seguros (fallback por aba). */
  locks: Pick<LockManager, 'request'> | null
  /** Canal entre abas; `null` quando `BroadcastChannel` não existe. */
  channel: AuthTabChannel | null
  /** Executa o `POST /auth/refresh`; rejeita se a renovação falhar. */
  performRefresh: () => Promise<void>
}

export interface SessionRefreshCoordinator {
  /** Geração atual da sessão; deve ser carimbada em cada requisição enviada. */
  getGeneration: () => number
  /**
   * Garante que a sessão foi renovada depois do envio da requisição carimbada
   * com `sentAtGeneration`. Serializa as renovações entre abas com Web Locks
   * para que o cookie `refreshToken` rotacionado nunca seja reapresentado.
   */
  refreshSession: (sentAtGeneration: number) => Promise<void>
}

/**
 * Coordena a renovação de sessão entre as abas do navegador.
 *
 * O navegador confirma o `Set-Cookie` antes de a resposta chegar ao JS, então
 * serializar as renovações basta para a próxima aba enviar o token novo. A
 * geração é só uma otimização: evita renovar de novo quando outra aba já o fez.
 *
 * Lacuna aceita: se o lock já foi liberado mas o broadcast `session-refreshed`
 * ainda não chegou (não há ordem garantida entre lock e canal), a aba renova
 * mais uma vez. É serializado e usa o token novo, então é seguro, só redundante.
 */
export const createSessionRefreshCoordinator = ({
  locks,
  channel,
  performRefresh,
}: SessionRefreshCoordinatorOptions): SessionRefreshCoordinator => {
  let generation = 0
  let abortController = new AbortController()

  const refreshAndPublish = async () => {
    await performRefresh()
    generation += 1
    channel?.post({ type: AUTH_TAB_MESSAGE_TYPES.sessionRefreshed })
  }

  channel?.subscribe((message) => {
    if (message.type === AUTH_TAB_MESSAGE_TYPES.sessionRefreshed) {
      generation += 1
      return
    }

    // Sessão encerrada em outra aba: cancela as esperas pelo lock. Sem flag
    // permanente, pois a mesma aba pode iniciar nova sessão sem recarregar.
    abortController.abort()
    abortController = new AbortController()
  })

  const refreshSession = async (sentAtGeneration: number): Promise<void> => {
    if (generation !== sentAtGeneration) {
      return
    }

    if (!locks) {
      await refreshAndPublish()
      return
    }

    let contended = false

    await locks.request(
      AUTH_TAB_SYNC.refreshLockName,
      { ifAvailable: true },
      async (lock) => {
        if (!lock) {
          contended = true
          return
        }

        if (generation !== sentAtGeneration) {
          return
        }

        await refreshAndPublish()
      }
    )

    if (!contended) {
      return
    }

    // Outra aba está renovando agora, ou seja, depois do 401 desta requisição:
    // o resultado dela já é mais novo. Só esperamos terminar, sem renovar e sem
    // incrementar a geração (o broadcast da aba dona do lock fará isso).
    await locks.request(
      AUTH_TAB_SYNC.refreshLockName,
      { signal: abortController.signal },
      async () => {}
    )
  }

  return {
    getGeneration: () => generation,
    refreshSession,
  }
}
