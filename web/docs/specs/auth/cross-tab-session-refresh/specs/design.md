---
area: auth
feature: cross-tab-session-refresh
type: spec-design
status: current
last_reviewed: 2026-12-10
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../auth/concepts/session-and-cookie-model.md
  - ../../../../auth/decisions/cross-tab-refresh-coordination.md
---

# Design — refresh de sessão coordenado entre abas

## Visão geral

O módulo `auth` ganha um coordenador de refresh por aba (`createSessionRefreshCoordinator`) que combina:

1. **Web Locks** (`navigator.locks`) como mutex entre abas;
2. um contador de **geração** por aba para pular refresh redundante;
3. um **`BroadcastChannel`** (`danfy:auth`) para propagar `session-refreshed` e `session-ended`.

O interceptor de resposta de `auth.api.ts` delega ao coordenador; a camada de store continua dona do logout e do redirecionamento.

## Rotas e URL

Sem novas rotas. O redirecionamento de fim de sessão continua sendo `AUTH_ROUTES.signInAlias` (`/sign-in`), executado pelo store.

## Constantes e tipos (`src/features/auth/constants/auth.constants.ts`)

```ts
AUTH_TAB_SYNC = {
  channelName: 'danfy:auth',
  refreshLockName: 'danfy:auth:refresh',
}

AUTH_TAB_MESSAGE_TYPES = {
  sessionRefreshed: 'session-refreshed',
  sessionEnded: 'session-ended',
}
```

## Canal entre abas (`src/features/auth/utils/authTabSync.ts`)

- `AuthTabMessage = { type: 'session-refreshed' | 'session-ended' }`.
- `interface AuthTabChannel { post(message); subscribe(listener) => unsubscribe }`.
- `parseAuthTabMessage(data: unknown)` valida mensagens recebidas e devolve `null` para formatos inválidos.
- `createAuthTabChannel()` devolve `null` quando `window.BroadcastChannel` não existe (ex.: jsdom); `authTabChannel` é o singleton do módulo.
- `BroadcastChannel` **não entrega a mensagem à própria instância emissora**; cada aba só reage ao que as outras publicam.

## Store (`src/features/auth/stores/auth.store.ts`)

- `logout()` captura `isAuthenticated` antes de limpar, limpa `sessionStorage` e zera o estado em memória; publica `{ type: 'session-ended' }` **somente se a aba estava autenticada** (`DEC-009`).
- Assinatura em nível de módulo: ao receber `session-ended` de outra aba **autenticada**, executa `useAuthStore.persist.clearStorage()` e `window.location.href = AUTH_ROUTES.signInAlias` (**não** chama mais `clearAuth()`: a aba recarrega e re-renderizar a página que sai até `/sign-in` consumiria o aviso de sign-in antes da recarga; ver spec `auth-error-contract-v2`, `DEC-009`); em aba não autenticada a mensagem é ignorada (sem recarregar, preserva o formulário de login).
- O `localStorage` `auth_logout` e o listener `storage` foram removidos (corte limpo, `DEC-003`).

## Coordenador (`src/features/auth/api/sessionRefreshCoordinator.ts`)

```ts
createSessionRefreshCoordinator({
  locks,          // Pick<LockManager, 'request'> | null
  channel,        // AuthTabChannel | null
  performRefresh, // () => Promise<void>
}) => {
  getGeneration(): number
  refreshSession(sentAtGeneration: number): Promise<void>
}
```

Estado interno: `generation` (inteiro por aba) e um `AbortController` corrente. A fábrica com dependências injetadas permite simular várias abas nos testes (`DEC-007`).

- `generation` incrementa **+1** após o refresh bem-sucedido desta aba e **+1** a cada `session-refreshed` recebido (`DEC-006`).
- `refreshSession(sentAtGeneration)`:
  1. Se `generation !== sentAtGeneration`, resolve imediatamente: alguém já renovou depois do envio da requisição.
  2. Sem `locks`: caminho por aba — `performRefresh()`, `generation++`, publica `session-refreshed`.
  3. Com `locks`: primeiro tenta `locks.request(AUTH_TAB_SYNC.refreshLockName, { ifAvailable: true }, async (lock) => { … })`.
     - **Lock livre** (`lock !== null`): reavalia `generation`; se inalterada, `await performRefresh()`, `generation++` e `channel?.post({ type: 'session-refreshed' })` — a publicação ocorre **antes** de liberar o lock.
     - **Lock ocupado por outra aba** (callback recebe `null`): a outra aba está renovando agora, ou seja, existe um refresh mais novo que a requisição que falhou. A aba espera a liberação com `locks.request(AUTH_TAB_SYNC.refreshLockName, { signal }, noop)` (ainda abortável por `session-ended`) e resolve **sem** renovar e **sem** incrementar a geração local (o `session-refreshed` recebido a incrementa).
     - **Lacuna aceita:** lock já liberado, mas `session-refreshed` ainda não entregue → a aba vê lock livre e geração inalterada e executa um refresh extra serializado, que usa o cookie novo e não é replay (`DEC-008`).
- Ao receber `session-ended`: `abort()` do controller corrente (esperas de lock pendentes rejeitam com `AbortError`) e substituição por um controller novo. **Não há flag permanente de "encerrado"**: a mesma aba pode autenticar de novo (SPA) e o refresh volta a funcionar.
- O coordenador não redireciona nem toca no store; isso pertence ao store.

### Por que a serialização basta

O navegador processa o `Set-Cookie` da resposta de refresh antes de entregá-la ao JS. Como o lock só é liberado depois que o callback termina, a próxima aba a adquirir o lock envia o refresh token já rotacionado. A verificação de geração e a regra de lock ocupado apenas evitam refreshes extras; falhar em detectá-los é seguro.

### Por que a geração sozinha não basta para quem espera

Validação em navegador real mostrou que o Chromium pode conceder o lock a uma aba em espera **antes** de ela receber o `session-refreshed` do `BroadcastChannel`: não há garantia de ordem entre o `BroadcastChannel` e a liberação do Web Lock. Nesse caso a geração ainda está desatualizada e uma aba esperando faria um segundo refresh (seguro por estar serializado, mas desnecessário). Por isso a espera por lock ocupado é tratada como sinal de refresh recente, e não a geração (`DEC-008`).

## `auth.api.ts`

- **Request interceptor:** carimba `config._authGeneration = coordinator.getGeneration()`.
- **Response interceptor (`401` sem `_retry`):** single-flight por aba com promessa compartilhada (`inFlight ??= coordinator.refreshSession(gen).finally(() => { inFlight = null })`). Substitui `isRefreshing`, `failedQueue` e `processQueue`. Depois do refresh, reexecuta a requisição com `_retry = true` (inclusive as que aguardaram a promessa compartilhada; `DEC-005`).
- **Falha do refresh:** se `axios.isAxiosError(err) && err.response?.status === 401`, chama `useAuthStore.getState().logout()` (que publica `session-ended`) e rejeita; qualquer outro erro rejeita sem logout e sem broadcast (`DEC-004`).
- O ramo `originalRequest.url?.includes(AUTH_API_ENDPOINTS.refresh)` foi removido: o refresh só é chamado por `axios.post` isolado, nunca pela instância `api`.
- **`performRefresh`:** `axios.post(`${apiBaseUrl}${AUTH_API_ENDPOINTS.refresh}`, {}, { withCredentials: true, headers })`, **sem timeout** de cliente: um refresh abortado cujo servidor já rotacionou deixaria o navegador com o token antigo e o próximo refresh seria replay (`DEC-002`).
- Montagem: `locks = typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null`; `channel = authTabChannel`.
- `403 EMAIL_VERIFICATION_REQUIRED` continua despachando `auth:email-verification-required`, inalterado.

## Diagrama — duas abas expirando juntas

```mermaid
sequenceDiagram
  autonumber
  participant A as Aba A
  participant L as navigator.locks
  participant API as Backend
  participant B as Aba B

  A->>API: GET /recurso (gen 0)
  B->>API: GET /outro (gen 0)
  API-->>A: 401
  API-->>B: 401
  A->>L: request(danfy:auth:refresh, ifAvailable)
  L-->>A: lock concedido
  B->>L: request(danfy:auth:refresh, ifAvailable)
  L-->>B: null (lock ocupado por A)
  Note over B: lock ocupado = A renova agora → B só espera a liberação
  B->>L: request(danfy:auth:refresh, { signal }, noop)
  A->>API: POST /auth/refresh (token T1)
  API-->>A: 200 + Set-Cookie (T2)
  Note over A: generation 0 → 1
  A-->>B: BroadcastChannel session-refreshed
  A->>L: libera lock
  L-->>B: espera concluída
  Note over B: sem novo refresh e sem alterar a geração (o broadcast a avança)
  A->>API: GET /recurso (_retry, cookie T2)
  B->>API: GET /outro (_retry, cookie T2)
```

Falha terminal: no passo do `POST /auth/refresh`, se a resposta for `401`, A chama `logout()` → `session-ended`; B aborta a espera pelo lock (`AbortError`), limpa estado e navega para `/sign-in`.

Se, ao contrário, o lock já tiver sido liberado por A antes de B tentar (e o `session-refreshed` ainda não tiver chegado a B), B vê o lock livre e a geração inalterada e faz um refresh extra, serializado e com o cookie novo (`DEC-008`).

## Donos de estado

| Estado | Dono |
| --- | --- |
| Geração e `AbortController` | closure do coordenador (por aba, memória) |
| Promessa de refresh em voo | closure de `auth.api.ts` (por aba) |
| Mutex entre abas | `navigator.locks` (navegador) |
| Sinais entre abas | `BroadcastChannel` `danfy:auth` |
| Usuário/`isAuthenticated` | `useAuthStore` (inalterado) |

Nenhum estado novo em Zustand, TanStack Query ou URL.

## Códigos de erro

Sem novos códigos em `src/shared/errors/apiErrorCodes.ts`. A decisão terminal usa apenas o status HTTP `401` do refresh (`DEC-004`); `POTENTIAL_SESSION_HIJACKING` continua tratado pela camada de erros existente.

## Fronteiras entre módulos

Todo o código novo vive em `src/features/auth/` (`api/`, `constants/`, `utils/`, `stores/`). Sem alterações em `docs/architecture/module-boundaries.md`; `DT-01` (reexport de `api` em `src/shared/lib/axios.ts`) permanece.

## Estratégia de testes (Vitest)

- **Coordenador** com `locks` simulado (fila FIFO que respeita `signal` e suporta `ifAvailable`, entregando `null` ao callback quando ocupado) e `channel` simulado: um único `performRefresh` para N chamadas concorrentes; aba que encontra o lock ocupado espera a liberação sem renovar e sem alterar a geração; lock concedido a quem espera antes do `session-refreshed` não gera refresh adicional; lock livre com geração inalterada gera um refresh (lacuna aceita, `DEC-008`); geração desatualizada resolve sem refresh; publicação de `session-refreshed` antes da liberação do lock; `session-ended` aborta esperas e a aba segue funcional depois; caminho sem `locks`.
- **`auth.api.ts`**: `401` concorrentes geram um refresh; falha `401` do refresh chama `logout()`; rede/`5xx`/`429` rejeitam sem logout; todas as requisições reexecutadas carregam `_retry = true`; `403 EMAIL_VERIFICATION_REQUIRED` inalterado.
- **Store**: `logout()` publica `session-ended`; mensagem recebida limpa a sessão persistida (`persist.clearStorage()`) e redireciona.
- **Canal**: `parseAuthTabMessage` rejeita formatos inválidos.

## Impacto documental

- `docs/auth/concepts/session-and-cookie-model.md`, `docs/auth/flows/session-lifecycle.md`, `docs/auth/reference/api-and-routes.md`, `docs/auth/README.md`.
- Nova [`DEC-AUTH-014`](../../../../auth/decisions/cross-tab-refresh-coordination.md) que supersede parcialmente [`DEC-AUTH-007`](../../../../auth/decisions/cookie-lifecycle-and-local-sync.md).
- `src/features/auth/AGENTS.md` (regra de refresh centralizado).
