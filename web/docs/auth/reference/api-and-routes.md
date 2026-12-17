---
area: auth
type: reference
status: current
last_reviewed: 2026-12-16
related:
  - ../README.md
  - ../concepts/session-and-cookie-model.md
  - ../concepts/verification-and-provider-states.md
  - ../../notifications/README.md
  - ../../architecture/api-error-handling.md
  - ../../architecture/module-boundaries.md
  - ../decisions/sign-in-notice-and-security-session-end.md
  - ../decisions/profile-and-google-start-guards.md
  - ../../specs/auth/auth-error-contract-v2/specs/requirements.md
  - ../../specs/shared/service-unavailable-handling/specs/requirements.md
---

# Referência de API, Rotas, Query Keys e Erros — `auth`

Fonte de verdade das rotas frontend, endpoints `/auth/*` e `/users/*`, query keys, eventos de janela e códigos de erro gerenciados em `src/features/auth/`.

Referências do contrato backend: `personal-finance-backend:docs/auth/reference/`, `personal-finance-backend:docs/users/reference/` e `personal-finance-backend:docs/integrations/frontend-error-handling.md`.

## Rotas Frontend (`AUTH_ROUTES` em `src/features/auth/constants/auth.constants.ts`)

| Constante | Rota | Acesso | Observação |
| --- | --- | --- | --- |
| `login` / `signInAlias` | `/login` e `/sign-in` | Pública | Tela de login (`signInAlias` usado no redirecionamento após `session-ended`). |
| `signUp` | `/sign-up` | Pública | Criação de conta por credenciais. |
| `authCallback` | `/auth/callback` | Pública (callback) | Retorno de OAuth Google (sem token em query). Com `?error=` (`account_link_required`, `google_email_not_verified`, `google_oauth_failed` ou outro) grava um `SignInNotice` e navega para `/sign-in`, sem `/users/me`. Sem `?error=`, se `GET /users/me` responder `503` de plataforma, preserva `/auth/callback` e renderiza `ServiceUnavailableScreen` *in-place* com retry (respeitando `Retry-After`). |
| `linkProviderCallback` | `/auth/link` | Autenticada (callback) | Retorno de vínculo Google via popup/janela (sem opener: toast e `replace` para `/settings/security`); `?error=` aceita `missing_state`, `invalid_state`, `google_provider_conflict` e `google_oauth_failed`. |
| `emailVerification` | `/verification-email` | Pública/Pendente | Confirmação explícita de token de verificação. |
| `emailVerificationPending` | `/email-verification-pending` | Pendente | Tela bloqueante para `PENDING_EMAIL_VERIFICATION`. |
| `dashboard` | `/dashboard` | Privada (`ACTIVE`) | Hospedada hoje em `src/features/auth/` (`DT-04`). |
| `accounts` | `/accounts` | Privada (`ACTIVE`) | Delegada ao módulo `accounts`. |
| `categories` | `/categories` | Privada (`ACTIVE`) | Delegada ao módulo `categories`. |
| `transactions` | `/transactions` | Privada (`ACTIVE`) | Delegada ao módulo `transactions`. |
| `fiscalNotes` | `/fiscal-notes` | Privada (`ACTIVE`) | Delegada a `FiscalNotesRoutePage` (`src/app/pages/`) + módulo `fiscal-notes`. |
| `notifications` | `/notifications` | Privada (`ACTIVE`) | Delegada a `NotificationsRoutePage` (`src/app/pages/`) + módulo `notifications`. |
| `settings` | `/settings` | Privada (`ACTIVE`) | Layout base de configurações. |
| `settingsAccount` | `/settings/account` | Privada (`ACTIVE`) | Perfil, username e avatar. |
| `settingsSecurity` | `/settings/security` | Privada (`ACTIVE`) | Providers, alteração de senha e sessões ativas; para `PENDING_EMAIL_VERIFICATION` oculta vínculos e troca de senha e orienta a verificar o e-mail. |
| `settingsNotifications` | `/settings/notifications` | Privada (`ACTIVE`) | Preferências de notificações. |
| `settingsPreferences` | `/settings/preferences` | Privada (`ACTIVE`) | Preferências gerais do usuário. |

Atalhos rápidos (`AUTH_QUICK_ACTION_ROUTES`):
- `income`: `/transactions?view=INCOME&create=INCOME`
- `expense`: `/transactions?view=EXPENSE&create=EXPENSE`
- `transfer`: `/transactions?view=TRANSFER&create=TRANSFER`
- `fiscalNote`: `/transactions?view=EXPENSE&create=FISCAL_NOTE` (botão **"Ler NFC-e"** no `MobileQuickActions`)
- `category`: `/categories?create=EXPENSE`

## Endpoints Consumidos (`AUTH_API_ENDPOINTS`)

### Autenticação, Sessões, Verificação, Providers e Senha (`/auth/*`)

| Método | Endpoint | Hook / Origem | Cache / Efeito |
| --- | --- | --- | --- |
| `POST` | `/auth/sign-up` | `useSignUp` | Seguido de `GET /users/me`; atualiza `useAuthStore.setAuth`. Validação local: `userName` 3–50 (`[a-zA-Z0-9_-]`), `firstName` 2–50 com a regex do backend, `lastName` 2–255 ([DEC-AUTH-016](../decisions/profile-and-google-start-guards.md)). |
| `POST` | `/auth/sign-in` | `useSignIn` | Seguido de `GET /users/me`; atualiza `useAuthStore.setAuth`. Corpo somente `{ email, password }`; `400 VALIDATION_ERROR` vira erro de campo. |
| `GET` | `/auth/google` | Redirecionamento navegador | Inicia fluxo OAuth Google; retorna em `/auth/callback`. O botão "Continuar com Google" fica desabilitado após o clique (reabilita em `pageshow` `persisted`) porque o `state` é ligado ao navegador (backend #170). |
| `POST` | `/auth/refresh` | Coordenador em `sessionRefreshCoordinator.ts` via interceptor de `auth.api.ts` | Renovação automática em `401`, serializada entre abas por Web Locks (`danfy:auth:refresh`), com `withCredentials: true` e sem timeout de cliente; só `401` na resposta encerra a sessão (`DEC-AUTH-014`; `POTENTIAL_SESSION_HIJACKING` usa `logout('security')` e mostra aviso, `DEC-AUTH-015`). `503 DATABASE_UNAVAILABLE` (ou `503` de plataforma) não encerra a sessão nem publica `session-ended`, propagando o erro `503`. |
| `POST` | `/auth/logout` | `useLogout` | `onSettled`: chama `useAuthStore.logout()` + `queryClient.clear()`. |
| `GET` | `/auth/sessions` | `useSessions` | Query key `['sessions']`, `staleTime: 2 min`. |
| `DELETE` | `/auth/sessions/:jti` | `useRevokeSession` | Invalida `['sessions']` (`exact: false`). |
| `POST` | `/auth/email-verification/confirm` | `useConfirmEmailVerification` | Invalida `['user']`. |
| `POST` | `/auth/email-verification/resend` | `useResendEmailVerification` | Invalida `['user']` e `['auth', 'email-verification', 'resend-status']`. |
| `GET` | `/auth/email-verification/resend/status` | `useEmailVerificationResendStatus` | Query key `['auth', 'email-verification', 'resend-status']`, `staleTime: 0`, `retry: false`. |
| `POST` | `/auth/providers/link/email` | `useLinkEmail` | Invalida `['user']`. |
| `GET` | `/auth/providers/link/google` | Fluxo popup/navegador | Inicia vínculo Google; retorna em `/auth/link`. |
| `GET` | `/auth/password/change/status` | `usePasswordChangeStatus` | Query key `['auth', 'password-change', 'status']`, `staleTime: 0`, `retry: false`, `refetchOnMount: 'always'`. |
| `POST` | `/auth/password/change` | `useChangePassword` | `retry: false`; sucesso validado encerra sessão localmente sem `POST /auth/logout`. |

### Usuário, Perfil, Username, Avatar e Leitura de Novidades (`/users/*`)

| Método | Endpoint | Hook / Origem | Cache / Efeito |
| --- | --- | --- | --- |
| `GET` | `/users/me` | `fetchCurrentUser` / `useUser` | Query key `['user']`, `staleTime: 5 min`, política `shouldRetryApiQuery(failureCount, error, 1)` (respeita `Retry-After` em `503`, inclui `lastChangelogSeenAt`). Em `503` de plataforma no boot (`AppRoutes`), em `handleEmailVerificationRequired` ou em `AuthCallbackPage`, não chama `clearAuth()` nem redireciona para `/sign-in`: preserva estado/URL e renderiza `ServiceUnavailableScreen` *in-place*. |
| `PATCH` | `/users/me` | `useUpdateProfile` | Atualiza `['user']` e `useAuthStore.setAuth`. Validação local: `firstName` 2–50 com a regex do backend (mesmo schema do cadastro), `lastName` 2–255; `firstName` antigo inválido bloqueia o envio com erro de campo até a correção. |
| `PUT` | `/users/me/username` | `useUpdateUsername` | Atualiza `['user']` e `useAuthStore.setAuth`. |
| `GET` | `/users/usernames/:username/availability` | `useUsernameAvailability` | Query key `['user', 'username-availability', username]`, `staleTime: 30 s`, `retry: false`. |
| `PUT` | `/users/me/avatar` | `useUpdateUserAvatar` | `multipart/form-data` (`file`); atualiza `avatarUrl` no cache/store e invalida `['user']`. |
| `DELETE` | `/users/me/avatar` | `useRemoveUserAvatar` | Define `avatarUrl: null` no cache/store e invalida `['user']`. |
| `POST` | `/users/me/changelog-seen` | `useMarkChangelogSeen` | Sem body; valida `{ object: "user.changelog_seen", lastChangelogSeenAt }` e atualiza monotonicamente `['user']` e `useAuthStore`. |

## Eventos de Janela e Storage

| Canal | Chave / Evento | Uso |
| --- | --- | --- |
| `window` (`CustomEvent`) | `auth:email-verification-required` | Disparado pelo interceptor em `403 EMAIL_VERIFICATION_REQUIRED`. |
| `window.postMessage` | `auth:google-link-success` / `auth:google-link-error` | Comunicação entre popup `/auth/link` e tela `/settings/security`. |
| `sessionStorage` | `auth-storage` | Persistência de `useAuthStore` por aba (sem tokens). |
| `BroadcastChannel` | `danfy:auth` (`AUTH_TAB_SYNC.channelName`) | Mensagens tipadas entre abas: `session-refreshed` (avança a geração de refresh das outras abas) e `session-ended` (logout propagado). `session-ended` aceita `reason?: 'security'`, que faz a aba autenticada receptora gravar o aviso `session-ended-security` antes de redirecionar. |
| Web Locks (`navigator.locks`) | `danfy:auth:refresh` (`AUTH_TAB_SYNC.refreshLockName`) | Mutex entre abas para `POST /auth/refresh`; ausente em contextos não seguros. |
| `sessionStorage` | `auth:sign-in-notice` (`AUTH_UI_STORAGE_KEYS.signInNotice`) | Aviso de sign-in pendente (`useSignInNoticeStore`): `{ notice }` com um dos cinco literais de `SignInNotice`; consumido uma vez por `SignInForm`. Sem tokens. |
| `localStorage` | `auth:sidebar-collapsed` | Estado persistido da sidebar do `AuthAppShell`. |

## Códigos de Erro do Domínio (`src/shared/errors/apiErrorCodes.ts`)

### Sessão e Providers
- `INVALID_ACCESS_TOKEN`, `INVALID_REFRESH_TOKEN`, `POTENTIAL_SESSION_HIJACKING`, `SESSION_NOT_FOUND`
- `AUTH_PROVIDER_ALREADY_LINKED`, `AUTH_PROVIDER_LINKED_TO_ANOTHER_USER`
- Códigos de callback de vínculo (`/auth/link?error=`) em `GOOGLE_LINK_ERROR_MESSAGES`: `missing_state`, `invalid_state`, `google_provider_conflict`, `google_oauth_failed`.
- `POTENTIAL_SESSION_HIJACKING` (`401` no refresh): aviso `session-ended-security` no sign-in; `INVALID_REFRESH_TOKEN`: sessão encerrada simples.

### Códigos de callback de login Google (`/auth/callback?error=`)

`GOOGLE_CALLBACK_ERROR_NOTICES` em `auth.constants.ts` mapeia para `SignInNotice`:

| `error` | `SignInNotice` | Superfície |
| --- | --- | --- |
| `account_link_required` | `google-account-link-required` | Aviso inline no sign-in |
| `google_email_not_verified` | `google-email-not-verified` | Aviso inline no sign-in |
| `google_oauth_failed` | `google-oauth-failed` | Aviso inline no sign-in |
| outro | `google-sign-in-failed` | Aviso inline no sign-in (copy genérica) |

Copy completa em [oauth-google](../flows/oauth-google.md); o aviso `session-ended-security` vem do fim de sessão por segurança ([session-lifecycle](../flows/session-lifecycle.md)).

### Erros globais de plataforma que afetam auth

- `VALIDATION_ERROR` (`400`) no sign-in: `details.fields` aplicado a `email`/`password`.
- `EMAIL_VERIFICATION_REQUIRED` (`403`): prevenido na UI para contas pendentes em vínculo e troca de senha (ações ocultas).
- `PAYLOAD_TOO_LARGE` (`413`), `UNSUPPORTED_MEDIA_TYPE` (`415`) e `BAD_REQUEST` (`400` antes do roteamento): copy genérica em `resolveApiError` ([api-error-handling](../../architecture/api-error-handling.md)).
- `DATABASE_UNAVAILABLE` e `SERVICE_UNAVAILABLE` (`503`, ou status `503` de plataforma detectado por `isPlatformServiceUnavailableError`): em `GET /users/me` no boot (`AppRoutes`), em `handleEmailVerificationRequired`, em `POST /auth/refresh` ou em `GET /users/me` de `AuthCallbackPage`, **não** encerram a sessão nem redirecionam para `/sign-in` — preservam estado/URL e renderizam `ServiceUnavailableScreen` *in-place* com opção de tentar novamente (respeitando `Retry-After` quando presente); em telas já carregadas exibem `ApiErrorAlert` inline preservando dados ([api-error-handling](../../architecture/api-error-handling.md)).

### Verificação de E-mail
- `EMAIL_VERIFICATION_REQUIRED`, `EMAIL_VERIFICATION_COOLDOWN_ACTIVE`, `EMAIL_VERIFICATION_DAILY_LIMIT_EXCEEDED`, `EMAIL_VERIFICATION_TOKEN_EXPIRED`, `EMAIL_VERIFICATION_TOKEN_INVALID`, `EMAIL_VERIFICATION_USER_BLOCKED`, `EMAIL_VERIFICATION_STATE_UNAVAILABLE`.

### Alteração de Senha
- `CURRENT_PASSWORD_INVALID`, `NEW_PASSWORD_MUST_DIFFER`, `PASSWORD_CHANGE_EMAIL_PROVIDER_REQUIRED`, `PASSWORD_CHANGE_BLOCKED`, `PASSWORD_CHANGE_COOLDOWN_ACTIVE`, `PASSWORD_CHANGE_DAILY_LIMIT_EXCEEDED`, `PASSWORD_CHANGE_OPERATION_PENDING`, `PASSWORD_CHANGE_COST_LIMITED`, `PASSWORD_CHANGE_STATE_UNAVAILABLE`.

### Usuário, Perfil, Username e Avatar
- `USER_EMAIL_ALREADY_EXISTS`, `USERNAME_ALREADY_EXISTS`, `INVALID_USERNAME_FORMAT`, `USER_NOT_FOUND`, `USER_UPDATE_INPUT_VOID`, `INVALID_USER`. `VALIDATION_ERROR` (`400`) em `firstName`/`userName` é prevenido pelos schemas de `utils/validation.ts` e, se vier do servidor, é aplicado ao campo por `applyApiFieldErrors`.
- `AVATAR_FILE_TOO_LARGE` (copy específica de 5 MB), `AVATAR_UPLOAD_FAILED`, `INVALID_AVATAR_IMAGE`, `UNSUPPORTED_AVATAR_FILE`. `PAYLOAD_TOO_LARGE` agora é genérico (corpo acima de 100 KB em qualquer rota).
