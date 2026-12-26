---
area: shared
feature: service-unavailable-handling
type: spec-design
status: current
last_reviewed: 2026-12-17
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/api-error-handling.md
  - ../../../../architecture/module-boundaries.md
---

# Design — tratamento de `503 DATABASE_UNAVAILABLE` e indisponibilidade temporária da plataforma

## 1. Fronteiras arquiteturais

- Todo o contrato de classificação, resolução e política de retry reside em `src/shared/errors/` (sem importar de `src/features/*` ou `src/app/`).
- A tela dedicada `ServiceUnavailableScreen` reside em `src/shared/components/organisms/ServiceUnavailableScreen.tsx` (importando apenas `@/shared/components/atoms/BrandLogo`, `@/shared/components/ui/button`, `lucide-react` e React).
- A integração de boot e `QueryClient` ocorre em `src/app/` (`src/app/providers/QueryProvider.tsx` e `src/app/routes/index.tsx`), mantendo estritamente a direção `app -> features -> shared`.
- `AuthCallbackPage` (`src/features/auth/components/templates/AuthCallbackPage.tsx`) e as queries de features consomem apenas exports públicos de `@/shared/errors` e `@/shared/components/organisms/ServiceUnavailableScreen`.

## 2. Catálogo e classificação de erros (`src/shared/errors/`)

### 2.1 `apiErrorCodes.ts`
Adicionar no bloco global:
```ts
databaseUnavailable: 'DATABASE_UNAVAILABLE',
serviceUnavailable: 'SERVICE_UNAVAILABLE',
```

### 2.2 `parseApiError.ts`
Adicionar helper público `isPlatformServiceUnavailableError(error: unknown): boolean`:
- Define o conjunto de códigos `503` restritos a subsistemas (que possuem copy própria e não representam queda geral da plataforma):
  - `API_ERROR_CODES.sefazTemporarilyUnavailable`
  - `API_ERROR_CODES.avatarUploadFailed`
  - `API_ERROR_CODES.emailVerificationStateUnavailable`
  - `API_ERROR_CODES.passwordChangeStateUnavailable`
- Retorna `true` se:
  - `code === API_ERROR_CODES.databaseUnavailable` ou `code === API_ERROR_CODES.serviceUnavailable`, OU
  - `statusCode === 503` e `(code === null || !SUBSYSTEM_UNAVAILABLE_CODES.has(code))`.

### 2.3 `resolveApiError.ts`
- Adicionar helper `temporaryServiceUnavailable(): Copy`:
  - `title`: `'Serviço temporariamente indisponível'`
  - `description`: `'Aguarde alguns instantes e tente novamente. Seus dados continuam nesta tela.'`
  - `recovery`: `'retry'`
- Mapear em `codeCopy`:
  - `[API_ERROR_CODES.databaseUnavailable]: temporaryServiceUnavailable()`
  - `[API_ERROR_CODES.serviceUnavailable]: temporaryServiceUnavailable()`
- Em `resolveStatusFallback`:
  - Tratar `if (statusCode === 503) { return temporaryServiceUnavailable() }` antes de `if (statusCode !== null && statusCode >= 500) { return serviceUnavailable() }`.
- Manter `[API_ERROR_CODES.internalServer]: serviceUnavailable()` e todos os códigos `503` de subsistema exatamente como estão.

### 2.4 `queryRetry.ts` (novo módulo em `src/shared/errors/`)
Exportado por `src/shared/errors/index.ts`:
- Constantes:
  - `DEFAULT_SERVICE_UNAVAILABLE_RETRY_DELAY_MS = 5000`
  - `MAX_AUTO_RETRY_AFTER_SECONDS = 30`
- `isServiceUnavailableRetryError(error: unknown): boolean`:
  - `getApiErrorStatus(error) === 503 || isApiErrorCode(error, API_ERROR_CODES.databaseUnavailable) || isApiErrorCode(error, API_ERROR_CODES.serviceUnavailable)`
- `shouldRetryApiQuery(failureCount: number, error: unknown, maxRetries = 1): boolean`:
  - Quando `isServiceUnavailableRetryError(error)`:
    - `const retryAfterSeconds = parseRetryAfterSeconds(error)`
    - Se `retryAfterSeconds !== null && retryAfterSeconds > MAX_AUTO_RETRY_AFTER_SECONDS`, retorna `false`.
    - Retorna `failureCount < 1` (teto rígido de 1 retentativa automática para `503`).
  - Caso contrário: retorna `failureCount < maxRetries`.
- `getApiQueryRetryDelay(attemptIndex: number, error: unknown): number`:
  - `const defaultDelayMs = Math.min(1000 * 2 ** attemptIndex, 30000)`
  - Se `isServiceUnavailableRetryError(error)`:
    - `const retryAfterSeconds = parseRetryAfterSeconds(error)`
    - `const minDelayMs = retryAfterSeconds !== null ? retryAfterSeconds * 1000 : DEFAULT_SERVICE_UNAVAILABLE_RETRY_DELAY_MS`
    - Retorna `Math.max(defaultDelayMs, minDelayMs)`
  - Caso contrário: retorna `defaultDelayMs`.

## 3. Configuração do TanStack Query (`QueryProvider` e queries de features)

### 3.1 `src/app/providers/QueryProvider.tsx`
- Exportar `createAppQueryClient()` (além de instanciar `queryClient`) com:
  ```ts
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => shouldRetryApiQuery(failureCount, error, 1),
      retryDelay: getApiQueryRetryDelay,
      refetchOnWindowFocus: false,
      staleTime: 1000 * 60 * 5,
    },
    mutations: {
      retry: false,
    },
  }
  ```

### 3.2 Alinhamento das queries com override de `retry`
Substituir `retry: (failureCount) => failureCount < 2` por `retry: (failureCount, error) => shouldRetryApiQuery(failureCount, error, 2)` nos seguintes arquivos (preservando `failureCount < 2` para `500`/rede e limitando `503` a 1 retentativa):
- `src/features/accounts/api/queries.ts` (`useAccountTemplates`, `useAccounts`, `useAccountSummary`)
- `src/features/budgets/api/queries.ts` (`useBudgetsOverview`)
- `src/features/categories/api/queries.ts` (`useCategories`, `useCategoryMetadata`)
- `src/features/fiscal-notes/api/queries.ts` (`useFiscalNotesList`; em `useFiscalNoteById` e `useTransactionFiscalNote`, manter o skip de `404`/`FISCAL_NOTE_NOT_FOUND` seguido de `shouldRetryApiQuery(failureCount, error, 2)`)
- `src/features/transactions/api/queries.ts` (`useTransactions`)
- `src/features/transactions/api/attachment.queries.ts` (`useTransactionAttachments`)
- `src/features/auth/api/queries.ts` (`useUser`: trocar `retry: 1` por `retry: (failureCount, error) => shouldRetryApiQuery(failureCount, error, 1)`)

## 4. Tela dedicada `ServiceUnavailableScreen`

Arquivo: `src/shared/components/organisms/ServiceUnavailableScreen.tsx`

Props:
```ts
export interface ServiceUnavailableScreenProps {
  onRetry: () => void
  isRetrying?: boolean
  retryAfterSeconds?: number | null
  attemptKey?: number
}
```

Comportamento e composição:
- Layout de tela cheia **sem card** diretamente sobre o canvas Danfy Dark (`bg-app-bg`), com foco tipográfico limpo, respiro generoso e centralização óptica:
  - `<main className="dark relative flex min-h-screen flex-col overflow-hidden bg-app-bg text-app-text">` com iluminação ambiente radial muito sutil baseada no token `brand` (`pointer-events-none`) apenas para profundidade de canvas, sem bordas de card ou caixas pesadas.
  - Cabeçalho superior discreto e sem caixa contendo `<BrandLogo className="w-24 sm:w-28" />`.
  - Área central aberta (`flex-1`, centralizada vertical e horizontalmente, `max-w-md`, alinhamento centralizado) sem `bg-card`, `border` de container ou `shadow-xl`.
  - Emblema visual concêntrico minimalista (substituindo o antigo quadrado `bg-destructive/15`): dois anéis circulares sutis com tokens semânticos (`border-app-border/60`, `bg-app-surface/40` externo; `border-app-border`, `bg-app-panel` interno), ícone `<CloudOff className="h-5 w-5 stroke-[1.6] text-app-muted" aria-hidden="true" />` e ponto indicador discreto em `bg-state-warning` (com anel de separação `ring-app-bg`), comunicando pausa temporária com calma e sem usar vermelho destrutivo agressivo.
  - Bloco `role="alert"` com `<h1>Serviço temporariamente indisponível</h1>` (`text-2xl font-semibold tracking-tight text-app-text sm:text-3xl`) e `<p>Não foi possível carregar o Danfy agora. Aguarde alguns instantes e tente novamente.</p>` (`max-w-sm text-sm leading-relaxed text-app-muted sm:text-base`).
  - Contagem regressiva opcional dirigida por `retryAfterSeconds` + `attemptKey`:
    - Quando `retryAfterSeconds` é inteiro positivo, inicializa `remainingSeconds = retryAfterSeconds` e decrementa a cada `1000 ms` via `window.setInterval` até `0`.
    - Enquanto `remainingSeconds > 0` ou `isRetrying` é `true`, o botão fica `disabled`.
    - Botão primário com `h-11 min-w-52 rounded-xl px-6 numeric` (`tabular-nums` para evitar deslocamento horizontal durante a contagem).
    - Texto do botão:
      - `isRetrying === true`: spinner + `Tentando novamente...`
      - `remainingSeconds > 0`: `Aguarde ${remainingSeconds}s`
      - pronto: ícone `RefreshCw` + `Tentar novamente`
    - Slot reservado (`min-h-5`) abaixo do botão para evitar salto vertical quando a contagem termina, renderizando a mensagem discreta `aria-live="polite"` durante o countdown: `Você poderá tentar novamente em instantes.`
- Zero menção a `503`, `DATABASE_UNAVAILABLE`, `PostgreSQL`, `banco de dados`, `API` ou `message` do backend.

## 5. Integração de boot e callback

### 5.1 `src/app/routes/index.tsx`
- Estado local em `AppRoutes`:
  - `bootUnavailable: { retryAfterSeconds: number | null; attempt: number } | null`
  - `isRetryingBoot: boolean`
- `runBootstrapAuth = useCallback(async (isManualRetry = false) => { ... }, [clearAuth, queryClient, setAuth])`:
  - Quando `isManualRetry`, liga `isRetryingBoot = true`.
  - `try`: `const user = await fetchCurrentUser()`, `setBootUnavailable(null)`, `setAuth(user)`, `queryClient.setQueryData(AUTH_QUERY_KEYS.user, user)`.
  - `catch (error)`:
    - Se `isPlatformServiceUnavailableError(error)`:
      - **Não** chama `clearAuth()`.
      - `setBootUnavailable((prev) => ({ retryAfterSeconds: parseRetryAfterSeconds(error), attempt: (prev?.attempt ?? 0) + 1 }))`.
    - Senão:
      - `setBootUnavailable(null)`
      - `clearAuth()`
  - `finally`: `setIsBootstrappingAuth(false)` e `setIsRetryingBoot(false)`.
- `handleEmailVerificationRequired`:
  - Se `fetchCurrentUser()` falhar com `isPlatformServiceUnavailableError(error)`:
    - Não chama `clearAuth()` nem navega para `/sign-in`; ativa `setBootUnavailable(...)`.
  - Caso contrário, mantém `clearAuth()` + `navigate(AUTH_ROUTES.signInAlias, { replace: true })`.
- `useRouteDocumentTitle(isServiceUnavailable: boolean)`:
  - Quando `isServiceUnavailable` é `true`, define `document.title = formatDocumentTitle('Serviço indisponível')`; ao recuperar, restaura o título da rota atual.
- Antes de retornar `<Routes>`:
  - Se `bootUnavailable !== null`, retorna `<ServiceUnavailableScreen retryAfterSeconds={bootUnavailable.retryAfterSeconds} attemptKey={bootUnavailable.attempt} isRetrying={isRetryingBoot} onRetry={() => void runBootstrapAuth(true)} />`.

### 5.2 `src/features/auth/components/templates/AuthCallbackPage.tsx`
- Extrair `completeAuth` para `useCallback` com estado `unavailable: { retryAfterSeconds: number | null; attempt: number } | null` e `isRetrying: boolean`.
- No `catch (requestError)`:
  - Se `isPlatformServiceUnavailableError(requestError)`:
    - Atualiza `unavailable` sem chamar `showApiErrorToast` nem navegar para `/sign-in`.
  - Caso contrário, mantém `showApiErrorToast(requestError, 'auth.sign-in')` + `navigate(AUTH_ROUTES.signInAlias, { replace: true })`.
- Quando `unavailable !== null`, renderiza `<ServiceUnavailableScreen ... onRetry={() => void completeAuth(true)} />`.

## 6. Estratégia de testes

- `src/shared/errors/resolveApiError.test.ts`: testa `DATABASE_UNAVAILABLE`, `SERVICE_UNAVAILABLE`, `503` sem código conhecido, `isPlatformServiceUnavailableError` (incluindo falsos positivos de subsistemas `503` e `500`), preservação de `INTERNAL_SERVER_ERROR` e ausência de vazamento de detalhes técnicos.
- `src/shared/errors/queryRetry.test.ts`: testa `shouldRetryApiQuery` (máx. 1 retry em `503`, sem retry quando `Retry-After > 30`, mantém `maxRetries` em `500`/rede) e `getApiQueryRetryDelay` (respeita `Retry-After * 1000`, fallback `5000ms` sem header, backoff padrão em `500`).
- `src/shared/components/organisms/ServiceUnavailableScreen.test.tsx`: testa copy segura sem detalhes técnicos, countdown `Retry-After`, reset em `attemptKey`, estado `isRetrying` e clique em `Tentar novamente`.
- `src/app/providers/QueryProvider.test.tsx`: testa no `QueryClient` real com fake timers que queries não repetem antes de `Retry-After` segundos (máx. 1 retry) e mutations nunca repetem sozinhas.
- `src/app/routes/index.test.tsx`: testa boot com `503 DATABASE_UNAVAILABLE` (não limpa auth, não navega para `/sign-in`, preserva URL, exibe `ServiceUnavailableScreen`, recupera no retry para rota autenticada ou para `/sign-in` se voltar `401`).
- `src/features/auth/components/templates/AuthCallbackPage.test.tsx`: testa `503 DATABASE_UNAVAILABLE` no `GET /users/me` exibindo `ServiceUnavailableScreen` e concluindo login no retry.
- `src/features/auth/api/auth.api.test.ts`: garante que `503 DATABASE_UNAVAILABLE` no `POST /auth/refresh` não chama `logout()` nem propaga `session-ended`, propagando o erro `503`.
- `src/features/budgets/components/organisms/BudgetFormSheet.test.tsx`: garante que `503 DATABASE_UNAVAILABLE` ao salvar mantém o sheet aberto com os valores digitados e exibe a copy de indisponibilidade temporária.

## 7. Impacto documental

- Atualizar `docs/architecture/api-error-handling.md` (bloco de `DATABASE_UNAVAILABLE`/`SERVICE_UNAVAILABLE`, política de retry com `Retry-After`, tela dedicada no boot).
- Atualizar `src/shared/AGENTS.md` (novos códigos, `queryRetry.ts` e `ServiceUnavailableScreen` no catálogo de componentes).
- Atualizar `docs/auth/flows/session-lifecycle.md`, `docs/auth/flows/oauth-google.md`, `docs/auth/concepts/session-and-cookie-model.md`, `docs/auth/reference/api-and-routes.md` e `src/features/auth/AGENTS.md`.
- Registrar a spec no índice `docs/README.md`.
