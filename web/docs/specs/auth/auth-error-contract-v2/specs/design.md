---
area: auth
feature: auth-error-contract-v2
type: spec-design
status: current
last_reviewed: 2026-12-10
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../auth/flows/oauth-google.md
  - ../../../../auth/flows/link-providers.md
  - ../../../../auth/flows/session-lifecycle.md
  - ../../../../auth/decisions/sign-in-notice-and-security-session-end.md
  - ../../../../architecture/api-error-handling.md
  - ../../cross-tab-session-refresh/specs/design.md
---

# Design — adaptação ao contrato de erros de auth v2

## Visão geral

O módulo `auth` ganha um **aviso de sign-in** (`SignInNotice`) persistido em `sessionStorage` por um store Zustand dedicado. Ele é a única superfície para três origens: o callback de login Google recusado (`/auth/callback?error=`), a aba que detectou `POTENTIAL_SESSION_HIJACKING` no refresh e as demais abas autenticadas que recebem `session-ended` com `reason: 'security'` (`DEC-001`, `DEC-002`). `SecuritySettings` passa a ocultar ações de segurança para contas pendentes (`DEC-004`), e `src/shared/errors` e os parsers de URL absorvem os novos limites do backend.

## Rotas e URL

Sem novas rotas. Rotas afetadas:

| Rota | Mudança |
| --- | --- |
| `/auth/callback` | Com `?error=`, não carrega `/users/me`; grava o aviso e navega (`replace`) para `AUTH_ROUTES.signInAlias`. Sem `?error=`, fluxo inalterado. |
| `/sign-in` (e alias `/login`) | Exibe o aviso inline quando há um pendente. Nenhum parâmetro de URL novo (`DEC-002`). |
| `/auth/link` | `?error=google_oauth_failed` entra no catálogo de mensagens. Sem janela de origem: toast e `replace` para `AUTH_ROUTES.settingsSecurity` (`/settings/security`) em sucesso, erro e sem parâmetros (`DEC-010`). |
| `/settings/security` | Estado pendente oculta ações e mostra orientação. |
| `/transactions`, `/fiscal-notes` | `page > 10000` na URL é ignorado (cai em `page = 1`); patch de URL com `page > 10000` mantém a página atual. `/categories` não lê `page` da URL e não muda. |

## Configuração de desenvolvimento

`vite.config.ts`: as entradas `/auth` e `/users` do proxy (`server` e `preview`) usam o mesmo `htmlBypass` das demais; navegações com `Accept: text/html` para `/auth/callback` e `/auth/link` (redirects do OAuth para `FRONTEND_URL`) devolvem a SPA em vez de serem proxiadas ao backend (`DEC-011`).

## Constantes e tipos (`src/features/auth/`)

- `types/oauth.types.ts`: `SignInNotice` (união literal `'session-ended-security' | 'google-account-link-required' | 'google-email-not-verified' | 'google-oauth-failed' | 'google-sign-in-failed'`) e `AuthSessionEndReason` (`'security'`); `OAuthCallbackParams.error` aceita `google_oauth_failed`; `LinkProviderCallbackParams` idem.
- `constants/auth.constants.ts`:
  - `SIGN_IN_NOTICES` (chaves camelCase → literais acima) e `SIGN_IN_NOTICE_COPY` (título e descrição por aviso, copy em [requirements.md](./requirements.md#copy-pt-br-verbatim)).
  - `GOOGLE_CALLBACK_ERROR_NOTICES`: `account_link_required` → `google-account-link-required`; `google_email_not_verified` → `google-email-not-verified`; `google_oauth_failed` → `google-oauth-failed`. Qualquer outro valor cai em `google-sign-in-failed` (resolução por `Object.prototype.hasOwnProperty`, sem atravessar a cadeia de protótipos).
  - `AUTH_SESSION_END_REASONS` (`security`).
  - `AUTH_UI_STORAGE_KEYS.signInNotice` (`auth:sign-in-notice`).
  - `GOOGLE_LINK_ERROR_MESSAGES.google_oauth_failed`: "Não foi possível concluir o vínculo com o Google. Tente novamente.".

## Store do aviso (`src/features/auth/stores/signInNotice.store.ts`)

`useSignInNoticeStore` (Zustand + `persist` com `createJSONStorage(() => sessionStorage)`, persistindo só `notice`):

- `notice: SignInNotice | null`;
- `setNotice(notice)`: substitui o aviso (vale o mais recente);
- `consumeNotice()`: devolve o aviso pendente e o zera, para ser exibido uma única vez.

`sessionStorage` é por aba: o aviso gravado numa aba só aparece na própria aba, e sobrevive ao `window.location.href = …` do receptor de `session-ended` (recarga completa) e à recarga manual antes de ser consumido. O store não guarda segredos nem dados do usuário.

## Callback Google (`AuthCallbackPage`)

- Com `?error=`: `resolveCallbackNotice(code)` → `useSignInNoticeStore.getState().setNotice(…)` → `navigate(AUTH_ROUTES.signInAlias, { replace: true })`. Sem toast e sem `/users/me`. `error_description` é ignorado (nunca exibido).
- Sem `?error=`: carrega `/users/me`, `setAuth`, invalida `AUTH_QUERY_KEYS.user` e navega por `resolvePostAuthRoute` (inalterado). Falha de `/users/me` continua em `showApiErrorToast` + sign-in (erro de sessão, não de callback).

## Sign-in

- `SignInForm` (organism) consome o aviso uma única vez na montagem (`useSignInNoticeStore.getState().consumeNotice()`) para estado local e o renderiza inline acima do formulário com `SignInNoticeAlert` (molecule): primitivo `ui/alert` (`Alert`, `AlertTitle`, `AlertDescription`, `AlertAction`), ícone `Info`, tokens `state-warning`, título e descrição de `SIGN_IN_NOTICE_COPY` e botão "Fechar aviso" para dispensar. Enviar o formulário também remove o aviso. Estado local, e não leitura direta do store, mantém o aviso visível ao remount do StrictMode; nunca depende só de cor.
- `SignInForm` aplica `400 VALIDATION_ERROR` com `applyApiFieldErrors` nos campos `email`/`password` (`SIGN_IN_FIELD_MAP`); `ApiErrorAlert` só aparece quando nenhum campo mapeado recebeu erro. O DTO enviado é montado explicitamente como `{ email, password }`; nenhum campo extra (o backend rejeita propriedades extras com `400`).

## Sessão encerrada por segurança

- `utils/authTabSync.ts`: `session-ended` aceita `reason?: 'security'`; `parseAuthTabMessage` descarta valores de `reason` desconhecidos mantendo compatibilidade com mensagens sem `reason` de abas ainda no bundle anterior.
- `stores/auth.store.ts`:
  - `logout(reason?: AuthSessionEndReason)`: limpa estado local; se `reason === 'security'`, grava `SIGN_IN_NOTICES.sessionEndedSecurity` no store do aviso; publica `session-ended` (com `reason` quando houver) **somente** se a aba estava autenticada (`DEC-009` de `cross-tab-session-refresh`).
  - Receptor do canal: apenas abas autenticadas reagem; com `reason === 'security'` gravam o aviso **antes** de limpar a sessão persistida (`useAuthStore.persist.clearStorage()`) e redirecionar por `window.location.href = AUTH_ROUTES.signInAlias`; **não** chamam `clearAuth()` (`DEC-009`).
- `api/auth.api.ts`: se o refresh responde `401`, decide o motivo por `getApiErrorCode(err)`: `POTENTIAL_SESSION_HIJACKING` → `logout('security')`; demais (`INVALID_REFRESH_TOKEN`, `UNAUTHORIZED`, corpo sem código) → `logout()`. Erros que não são `401` continuam sem logout (`DEC-004` de `cross-tab-session-refresh`).

```mermaid
sequenceDiagram
  autonumber
  participant A as Aba A (refresh 401)
  participant API as Backend
  participant N as sessionStorage (aviso)
  participant B as Aba B (autenticada)

  A->>API: POST /auth/refresh (token já rotacionado)
  API-->>A: 401 POTENTIAL_SESSION_HIJACKING (todas as sessões revogadas)
  A->>N: setNotice(session-ended-security) (sessionStorage de A)
  A-->>B: session-ended { reason: security }
  B->>N: setNotice(session-ended-security) (sessionStorage de B)
  A->>A: navega para /sign-in e mostra o aviso
  B->>B: persist.clearStorage + recarrega em /sign-in e mostra o aviso
```

## Conta pendente (`SecuritySettings`)

`isPendingEmailVerification(user)` (`utils/emailVerification`) define o estado. Quando pendente:

- não renderiza o botão de vincular Google, o formulário de vincular e-mail/senha nem o gatilho/diálogo de alteração de senha;
- o handler de vínculo Google retorna cedo (defesa em profundidade: a navegação nunca é disparada);
- não monta `ChangePasswordDialog`, único consumidor de `usePasswordChangeStatus`, logo não há `GET /auth/password/change/status`;
- mostra `Alert` (`ui/alert`, título "Confirmação de e-mail pendente") com "Confirme seu e-mail para vincular métodos de login ou alterar a senha." e ação **Verificar e-mail** (`Link` para `AUTH_ROUTES.emailVerificationPending`, botão `h-11 rounded-xl` padrão Danfy);
- sessões ativas (listar/revogar) continuam renderizadas.

A decisão de **ocultar** e não só desabilitar está em `DEC-004`.

## Erros compartilhados (`src/shared/errors`)

- `apiErrorCodes.ts`: `UNSUPPORTED_MEDIA_TYPE` (`415`) e `BAD_REQUEST` (`400`, request malformada rejeitada antes do roteamento, `details: null`) novos; `PAYLOAD_TOO_LARGE` movido para o bloco global de plataforma (`413`, genérico) e `AVATAR_FILE_TOO_LARGE` mantém a copy específica de avatar.
- `resolveApiError.ts`: `PAYLOAD_TOO_LARGE` → "Conteúdo grande demais" (`correct-fields`); `UNSUPPORTED_MEDIA_TYPE` e `BAD_REQUEST` → "Não foi possível enviar estes dados" ("Atualize a página e tente novamente.", mesma copy); `POTENTIAL_SESSION_HIJACKING` → "Sua sessão foi encerrada por segurança" com recuperação `sign-in`; `INVALID_REFRESH_TOKEN` permanece com a copy de sessão encerrada simples. O contexto de upload de avatar continua resolvendo `AVATAR_FILE_TOO_LARGE`/`UNSUPPORTED_AVATAR_FILE` pelos códigos próprios.
- `VALIDATION_ERROR` sem `details.fields`: em contextos de leitura (`*.list`, `*.detail`, `*.get`, `*.overview`, `accounts.summary`, `accounts.templates`, `categories.metadata`, `auth.sessions.list`, `transactions.attachments.list`) resolve para a copy de falha de carregamento do contexto, e não para "Corrija os campos destacados"; contextos de formulário permanecem inalterados.
- Catálogo e superfícies documentados em [`api-error-handling.md`](../../../../architecture/api-error-handling.md).

## Limites de validação

- `src/shared/config/pagination.ts`: `API_MAX_PAGE = 10000` (constante compartilhada; `src/shared/` não depende de features).
- Parsers de URL (`transactionUrl.utils.ts` e `fiscalNoteListUrl.utils.ts`) tratam `page > API_MAX_PAGE` como inválido e usam o padrão (página 1), como já fazem para valores não numéricos; ao aplicar um patch com `page > API_MAX_PAGE` mantêm a página atual. A listagem de categorias guarda `page` em estado local derivado da paginação do servidor e não é alterada.
- `categoryFormSchema.sortOrder`: `.max(2147483647)` com a mensagem "Use um número de até 2.147.483.647.".

## Validação de nomes e username (cadastro e perfil)

Contrato backend #180 (`api/src/common/models/constants/user.constants.ts`): `firstName` (`POST /auth/sign-up`, `PATCH /users/me`) aparado, 2–50 caracteres e `/^(?!.*\b(?:https?|www)\b)[\p{L}\p{M}]+(?:[ '’-][\p{L}\p{M}]+)*$/iu`; `lastName` 2–255; `userName` do cadastro 3–50 e `/^[a-zA-Z0-9_-]+$/`.

- `src/features/auth/utils/validation.ts`: um **schema Zod compartilhado de `firstName`** (`trim()` → `min(2)` → `max(50)` → `regex` com a mesma expressão do backend, flags `iu`, mensagem "Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres" para padrão e tamanho máximo) é reutilizado por `signUpSchema` e `updateProfileSchema`. O mesmo schema nos dois formulários impede divergência entre cadastro e edição; o `firstName` do cadastro permanece opcional (valor vazio não é enviado) (`DEC-012`).
- `lastName` não muda (2–255); `signUpSchema.userName` passa a `min(3)`, `max(50)` e `/^[a-zA-Z0-9_-]+$/`. `updateUsernameSchema` e a checagem de disponibilidade permanecem como estão.
- `SignUpForm` e `AccountProfileForm` exibem o erro do schema no campo (`FormField`) e continuam aplicando `400 VALIDATION_ERROR` do servidor com `applyApiFieldErrors`. `buildSignUpDto` e o DTO de perfil enviam o `firstName` já aparado.
- Contas antigas: o valor persistido no backend pode violar a regra e `GET /users/me` o devolve como está (a conta funciona). `AccountProfileForm` preenche o formulário com esse valor e, como o schema valida o formulário inteiro, o envio é bloqueado com o erro de campo até a correção. Nenhum bloqueio ocorre fora do formulário de perfil.

## Botões Google desabilitados após o clique

O backend #170 amarra o `state` de `GET /auth/google` e de `GET /auth/providers/link/google` ao navegador (cookie): iniciar o fluxo de novo no mesmo navegador invalida o `state` anterior, e o callback da largada antiga retorna `error=google_oauth_failed`. A UI evita a segunda largada (`DEC-013`):

- "Continuar com Google" (`SocialButton`, usado por `LoginPage` em sign-in e sign-up) e "Vincular Google" (`SecuritySettings`) entram em estado `disabled` no primeiro clique, antes da navegação.
- Um listener de `pageshow` (`event.persisted === true`) reabilita o botão quando o navegador restaura a página do bfcache (usuário voltou do consentimento do Google); sem restauração a página é recarregada e o estado nasce limpo. O listener é removido na desmontagem.
- A navegação continua apontando para a URL absoluta do backend (`DEC-011`). `AUTH_WINDOW_MESSAGES`/`LinkProviderCallbackPage` e `/auth/link?error=invalid_state` permanecem inalterados (mensagem existente de `GOOGLE_LINK_ERROR_MESSAGES`).
- Várias abas do mesmo navegador iniciando OAuth em paralelo continuam possíveis; o frontend só evita a duplicação dentro da mesma página.

## Donos de estado

| Estado | Dono |
| --- | --- |
| Aviso de sign-in pendente | `useSignInNoticeStore` (Zustand, `sessionStorage` por aba) |
| Usuário/`isAuthenticated` | `useAuthStore` (inalterado) |
| Motivo de fim de sessão entre abas | mensagem `session-ended` do `BroadcastChannel` `danfy:auth` (`reason`) |
| Estado pendente da conta | `useUser()` (`status`), derivado em `SecuritySettings` |
| `page` das listagens | URL (query string), com limite no parser |

Nenhum estado novo em TanStack Query.

## Códigos de erro

| Código | Status | Origem | Superfície / recuperação |
| --- | --- | --- | --- |
| `POTENTIAL_SESSION_HIJACKING` | `401` | `POST /auth/refresh` | Aviso `session-ended-security` no sign-in; entrar de novo |
| `INVALID_REFRESH_TOKEN` | `401` | `POST /auth/refresh` | Sessão encerrada simples (sem aviso de segurança) |
| `EMAIL_VERIFICATION_REQUIRED` | `403` | vínculo Google/e-mail, troca de senha e status | Prevenido na UI (ações ocultas); interceptor mantém `auth:email-verification-required` |
| `VALIDATION_ERROR` | `400` | `POST /auth/sign-in`, `POST /auth/sign-up` (`firstName`, `userName`), `PATCH /users/me` (`firstName`) e demais | Prevenido no cliente pelo schema; `applyApiFieldErrors` como rede de segurança |
| `PAYLOAD_TOO_LARGE` | `413` | qualquer rota (parser) | `ApiErrorAlert`/toast com copy genérica (recuperação `correct-fields`) |
| `UNSUPPORTED_MEDIA_TYPE` | `415` | qualquer rota (parser) | `ApiErrorAlert`/toast com copy genérica |
| `BAD_REQUEST` | `400` | qualquer rota (parser, antes do roteamento) | `ApiErrorAlert`/toast, mesma copy de `415` |
| `account_link_required`, `google_email_not_verified`, `google_oauth_failed` | redirect | `/auth/callback?error=` | Aviso inline no sign-in |
| `google_oauth_failed` | redirect | `/auth/link?error=` (também quando uma largada anterior foi invalidada pelo `state` ligado ao navegador, #170) | `GOOGLE_LINK_ERROR_MESSAGES` |
| `invalid_state` | redirect | `/auth/link?error=` | `GOOGLE_LINK_ERROR_MESSAGES` (mensagem existente, inalterada) |

## Fronteiras entre módulos

Código novo em `src/features/auth/` (store, constantes, tipos, páginas) e `src/shared/` (`errors`, `config/pagination.ts`). Os módulos `transactions` e `fiscal-notes` consomem apenas a constante compartilhada; `categories` só ganha o limite de `sortOrder` no schema. Sem alterações em `docs/architecture/module-boundaries.md`.

## Estratégia de testes (Vitest + Testing Library)

- **Store do aviso:** `setNotice`/`consumeNotice` e persistência em `sessionStorage`.
- **`AuthCallbackPage`:** cada `?error=` conhecido e um desconhecido gravam o aviso correto e navegam para `/sign-in` sem chamar `/users/me`; sem `error` mantém o fluxo de sessão.
- **Sign-in:** aviso renderizado com título/descrição corretos; `400 VALIDATION_ERROR` aplica erros de campo e o payload tem só `email` e `password`.
- **`LinkProviderCallbackPage`:** `google_oauth_failed` resolve a mensagem nova.
- **Store de auth e `auth.api.ts`:** `logout('security')` grava o aviso e publica `reason: 'security'`; mensagem recebida em aba autenticada grava o aviso, chama `persist.clearStorage()` (sem `clearAuth()`) e redireciona; `INVALID_REFRESH_TOKEN` não grava aviso; aba não autenticada ignora.
- **`SecuritySettings`:** conta pendente não renderiza as ações, mostra a orientação com link para `AUTH_ROUTES.emailVerificationPending` e não chama `GET /auth/password/change/status`; conta ativa inalterada.
- **Schemas de nome/username:** `firstName` válido (`Ana`, `Jean-Luc`, `O'Neil`, `O’Neil`, `José Maria`, acentos/marcas Unicode, `"  Ana  "` aparado) e inválido (1 e 51 caracteres, dois espaços internos, separador no início/fim, dígitos, símbolos, `www`, `https`, `HTTPS`); `userName` 2/3/50/51 caracteres e com `-`, `_`, `.` e espaço; `lastName` 2/255/256 inalterado; `signUpSchema` e `updateProfileSchema` compartilham a mesma regra.
- **`AccountProfileForm`:** conta com `firstName` inválido vindo do backend mostra o erro de campo ao salvar e não chama `PATCH /users/me`; corrigido, envia o valor aparado.
- **`SocialButton` e botão "Vincular Google" de `SecuritySettings`:** o clique desabilita o botão e uma segunda interação não navega de novo; `pageshow` com `persisted: true` reabilita; `persisted: false` não reabilita.
- **`resolveApiError`:** `413` genérico, `415`, `BAD_REQUEST`, hijacking, avatar e `VALIDATION_ERROR` sem campos em contexto de leitura vs. formulário.
- **Parsers de URL e schema:** `page = 10000` válido, `10001` ignorado (e patch com `10001` mantém a página atual); `sortOrder = 2147483647` válido, `2147483648` rejeitado.

## Impacto documental

- `docs/auth/`: `flows/oauth-google.md`, `flows/link-providers.md`, `flows/session-lifecycle.md`, `flows/sign-in.md`, `components/oauth-callback.md`, `components/sign-in-form.md`, `components/security-provider-controls.md`, `concepts/session-and-cookie-model.md`, `concepts/verification-and-provider-states.md`, `reference/api-and-routes.md`, `README.md` e nova [`DEC-AUTH-015`](../../../../auth/decisions/sign-in-notice-and-security-session-end.md).
- `docs/architecture/api-error-handling.md` e docs de `transactions` e `fiscal-notes` (limite de `page`) e `categories` (`sortOrder`).
- `docs/auth/flows/{sign-up,manage-profile,oauth-google,link-providers}.md`, `docs/auth/components/{sign-up-form,profile-editor,sign-in-form,security-provider-controls}.md` e `docs/auth/reference/api-and-routes.md` descrevem a validação de `firstName`/`userName` e os botões Google desabilitados (`DEC-012`, `DEC-013`).
- `src/features/auth/AGENTS.md` (invariante do aviso de sign-in, do gate de conta pendente, da validação de nomes e dos botões Google).
