---
area: auth
type: concept
status: current
last_reviewed: 2026-12-16
related:
  - ../README.md
  - ./verification-and-provider-states.md
  - ../flows/session-lifecycle.md
  - ../flows/authenticated-shell-routing.md
  - ../decisions/session-by-http-only-cookie.md
  - ../decisions/cookie-lifecycle-and-local-sync.md
  - ../decisions/cross-tab-refresh-coordination.md
  - ../decisions/terminal-success.md
  - ../decisions/sign-in-notice-and-security-session-end.md
  - ../../specs/auth/cross-tab-session-refresh/specs/design.md
  - ../../specs/shared/service-unavailable-handling/specs/requirements.md
  - ../reference/api-and-routes.md
---

# Modelo de Sessão, Cookies HttpOnly e Sincronização

Este documento descreve como o frontend da Danfy autentica requisições, mantém o estado local sincronizado com o backend e propaga encerramento de sessão entre abas.

## Cookies HttpOnly como Única Fonte de Credencial

A aplicação **nunca** armazena JWTs ou refresh tokens em `localStorage`, `sessionStorage` ou memória JavaScript, nem envia headers `Authorization: Bearer`:

- A instância Axios central (`api` em `src/features/auth/api/auth.api.ts`) configura `withCredentials: true` e header fixo `X-Requested-With: XMLHttpRequest`.
- A identidade ativa do usuário é sempre resolvida via `GET /users/me` (`fetchCurrentUser` / `useUser`), nunca por `/auth/me`.
- Callbacks de OAuth (`/auth/callback`, `/auth/link`) não recebem tokens na query string; o backend define os cookies diretamente e o frontend hidrata o usuário via `GET /users/me` (ver [`DEC-AUTH-002`](../decisions/session-by-http-only-cookie.md) e [`DEC-AUTH-004`](../decisions/callback-without-token-query.md)).

## Estado Local vs. Estado Remoto

| Camada | Artefato | Responsabilidade |
| --- | --- | --- |
| Estado remoto | `useUser()` (`AUTH_QUERY_KEYS.user = ['user']`) | Fonte autoritativa do objeto `User` (`status`, `providers`, `email`, `userName`, `avatarUrl`), `staleTime: 5 min`, política `shouldRetryApiQuery(failureCount, error, 1)` (máx. 1 retentativa respeitando `Retry-After` em `503`). |
| Estado de sessão UI | `useAuthStore` (`src/features/auth/stores/auth.store.ts`) | Mantém `user`, `isAuthenticated` e `isLoading`, persistido em `sessionStorage` sob a chave `auth-storage` apenas para hidratação rápida da interface. |
| Sessões ativas | `useSessions()` (`AUTH_QUERY_KEYS.sessions = ['sessions']`) | Lista sessões/dispositivos retornados por `GET /auth/sessions` (`staleTime: 2 min`). |

## Refresh Serializado em `401` (Entre Abas)

O `refreshToken` é um cookie HttpOnly compartilhado por todas as abas do navegador, e o backend rotaciona o token a cada `POST /auth/refresh` (a reapresentação de um token já rotacionado é tratada como sequestro de sessão e revoga todas as sessões do usuário; ver `personal-finance-backend` issue #171). Por isso **existe no máximo um `POST /auth/refresh` em voo entre todas as abas**, coordenado por `createSessionRefreshCoordinator` (`src/features/auth/api/sessionRefreshCoordinator.ts`) e consumido pelo interceptor de `src/features/auth/api/auth.api.ts`:

1. **Carimbo de geração:** o interceptor de requisição grava `_authGeneration = coordinator.getGeneration()` em cada requisição. A *geração* é um contador por aba que avança após o refresh bem-sucedido desta aba e a cada `session-refreshed` recebido de outra aba.
2. **Single-flight por aba:** quando uma requisição protegida retorna `401` e ainda não possui `_retry = true`, o interceptor usa uma única promessa compartilhada (`inFlight`) por aba; todas as requisições `401` concorrentes da aba aguardam o mesmo `refreshSession(generation)`.
3. **Pular refresh redundante:** se a geração atual difere da carimbada na requisição, outra aba (ou esta) já renovou a sessão depois do envio; `refreshSession` resolve sem chamar o backend.
4. **Mutex entre abas (Web Locks):** caso contrário, a aba tenta `navigator.locks.request('danfy:auth:refresh', { ifAvailable: true }, …)` (`AUTH_TAB_SYNC.refreshLockName`).
   - **Lock livre:** dentro do lock a geração é reavaliada; se inalterada, executa `POST /auth/refresh` (chamada `axios.post` isolada, `withCredentials: true`, **sem timeout de cliente**), avança a geração e publica `session-refreshed` no `BroadcastChannel` `danfy:auth` **antes de liberar o lock**.
   - **Lock ocupado por outra aba:** essa aba está renovando agora, ou seja, há um refresh mais novo que a requisição que falhou. A aba espera a liberação do lock (`locks.request(name, { signal }, noop)`, ainda abortável por `session-ended`) e reaproveita o resultado **sem renovar e sem incrementar a geração local** (o `session-refreshed` recebido a incrementa). Isso é necessário porque o Chromium pode conceder o lock a uma aba em espera antes de ela receber o `session-refreshed`, então a geração sozinha não detecta o refresh recém-feito.
   - **Lacuna aceita:** se o lock já foi liberado e o `session-refreshed` ainda não foi entregue, a aba vê lock livre e geração inalterada e faz um refresh extra, serializado e com o cookie novo (não é replay).

   Como o navegador confirma o `Set-Cookie` antes de entregar a resposta ao JavaScript, a próxima aba a obter o lock já envia o token novo; a serialização sozinha garante a correção e tanto a checagem de geração quanto a regra de lock ocupado são apenas otimizações.
5. **Sucesso:** as requisições originais são reexecutadas com `_retry = true` (inclusive as que aguardaram a promessa compartilhada).
6. **Falha terminal somente com `401` no refresh:** se `POST /auth/refresh` responder HTTP `401`, o interceptor chama `useAuthStore.getState().logout()` (que publica `session-ended`) e rejeita o erro. Se o `code` da resposta for `POTENTIAL_SESSION_HIJACKING`, chama `logout('security')`: grava o aviso `session-ended-security` (`useSignInNoticeStore`, `sessionStorage`) e publica `session-ended` com `reason: 'security'` ([`DEC-AUTH-015`](../decisions/sign-in-notice-and-security-session-end.md)); `INVALID_REFRESH_TOKEN` e demais `401` mantêm `logout()` sem aviso. Erro de rede, `5xx` (incluindo `503 DATABASE_UNAVAILABLE`), `429` ou qualquer outro status rejeita as requisições pendentes com o erro, **mantém a sessão e não publica nada no canal**.
7. **`session-ended` recebido:** o coordenador aborta esperas de lock pendentes (rejeitam com `AbortError`) e passa a usar um `AbortController` novo. Não existe flag permanente de "encerrado": a mesma aba pode autenticar de novo sem recarregar e o refresh continua funcionando. O coordenador não redireciona nem altera o store; isso é responsabilidade do store (seção abaixo).

**Contextos sem `navigator.locks`:** o Web Locks só existe em contextos seguros. Em contextos não seguros (ex.: desenvolvimento via HTTP em IP de LAN) o coordenador usa apenas o single-flight por aba, sem fallback por `localStorage` (não atômico e sincronizado de forma assíncrona entre processos no Chrome, o que daria falsa segurança). Em ambientes sem `BroadcastChannel` (ex.: jsdom) o canal é `null` e não há publicação nem recepção.

**Riscos residuais aceitos** ([`DEC-AUTH-014`](../decisions/cross-tab-refresh-coordination.md)): abas ainda executando o bundle anterior (sem lock) e respostas de refresh perdidas (recarregar/fechar a aba ou queda de rede durante o refresh, deixando o navegador com o token antigo).

**Indisponibilidade temporária (`503`) no boot e no callback:** se `GET /users/me` no boot (`AppRoutes`), o `POST /auth/refresh` disparado por ele ou `GET /users/me` em `AuthCallbackPage` responder `503 DATABASE_UNAVAILABLE` (ou outro `503` de plataforma identificado por `isPlatformServiceUnavailableError`), a aplicação **não** chama `clearAuth()`/`logout()` e **não** redireciona para `/sign-in`: preserva o estado e a URL atual (incluindo query string) e renderiza `ServiceUnavailableScreen` *in-place* com opção de tentar novamente (respeitando `Retry-After` quando presente).

**Limitação observada no bootstrap:** todo carregamento anônimo de uma página pública faz `GET /users/me` → `POST /auth/refresh` (`401`), consumindo o throttle de refresh do backend (5 por minuto por IP); um `429` no bootstrap faz uma sessão válida parecer deslogada até o próximo carregamento. Comportamento anterior ao `auth-error-contract-v2`, fora do escopo dele.

## Evento Global de Verificação de E-mail (`403`)

Quando qualquer resposta retorna HTTP `403` com `code === 'EMAIL_VERIFICATION_REQUIRED'`:

- O interceptor não tenta refresh; ele despacha o evento customizado `window.dispatchEvent(new CustomEvent('auth:email-verification-required'))` (`AUTH_WINDOW_MESSAGES.emailVerificationRequired`) e rejeita o erro.
- Os guards do shell escutam esse evento (`handleEmailVerificationRequired` em `AppRoutes`) para revalidar `fetchCurrentUser()` e redirecionar o usuário ao fluxo de verificação pendente. Se essa revalidação falhar com `503` de plataforma (`isPlatformServiceUnavailableError`), `AppRoutes` **não** chama `clearAuth()` nem redireciona para `/sign-in`: preserva estado/URL e renderiza `ServiceUnavailableScreen` *in-place* com retry (respeitando `Retry-After` quando presente).

## Logout e Sincronização Entre Abas

- **`useLogout()` (`POST /auth/logout`):** no `onSettled`, sempre chama `useAuthStore.logout()` e `queryClient.clear()`, garantindo limpeza local mesmo que a chamada de logout falhe no servidor.
- **`useAuthStore.logout()`:** captura `isAuthenticated` antes de limpar, limpa `sessionStorage`, zera o estado em memória e publica `{ type: 'session-ended' }` (com `reason: 'security'` quando chamado como `logout('security')`, que também grava o aviso de sign-in local) no `BroadcastChannel` `danfy:auth` (`AUTH_TAB_SYNC.channelName`) **somente se a aba estava autenticada**. Uma aba já deslogada (ex.: bootstrap em `/sign-in`: `GET /users/me` `401` → refresh `401` → `logout()`) não anuncia nada; antes isso fazia as outras abas recarregarem, refazerem o bootstrap e anunciarem de volta, num laço só interrompido pelo throttle do backend.
- **Recepção em outras abas:** o store assina o canal (`authTabChannel` em `src/features/auth/utils/authTabSync.ts`); ao receber `session-ended` numa aba **autenticada**, grava o aviso `session-ended-security` quando `reason === 'security'` e então executa `useAuthStore.persist.clearStorage()` (limpa só a sessão persistida em `sessionStorage`, sem tocar no estado em memória) e redireciona via `window.location.href = AUTH_ROUTES.signInAlias` (`/sign-in`), **sem** chamar `clearAuth()`: a aba recarrega em seguida, e re-renderizar a página que está saindo levaria a `/sign-in`, cujo `SignInForm` consumiria o aviso antes de a recarga ser efetivada, deixando a aba recarregada sem aviso (`DEC-AUTH-015`, `DEC-009` da spec `auth-error-contract-v2`). Abas não autenticadas ignoram a mensagem (sem recarregar; preserva um formulário de login parcialmente preenchido). `BroadcastChannel` não entrega a mensagem à aba emissora, que já tratou seu próprio estado localmente. Mensagens com formato inválido são descartadas por `parseAuthTabMessage`. Não há mais broadcast por `localStorage` nem listener `storage` ([`DEC-AUTH-014`](../decisions/cross-tab-refresh-coordination.md)). Limitação aceita: após um logout propagado, o bootstrap de cada aba redirecionada ainda envia um `POST /auth/refresh` sem cookie (`401` simples, sem revogação e sem broadcast).
- **Sucesso terminal na troca de senha (`DEC-AUTH-011`):** após `POST /auth/password/change` retornar sucesso validado, o backend já revogou todas as sessões; o frontend limpa store e cache localmente sem chamar `POST /auth/logout` nem `POST /auth/refresh`. A limpeza reutiliza `useAuthStore.logout()` e, portanto, também publica `session-ended` para as demais abas.
