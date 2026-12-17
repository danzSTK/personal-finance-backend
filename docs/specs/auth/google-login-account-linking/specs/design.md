---
area: auth
feature: google-login-account-linking
type: spec-design
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/90
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
---

# Design - Login Google Sem Vínculo Automático Por E-mail

## Camadas Tocadas

| Camada | Arquivo | Mudança |
|---|---|---|
| Application | `auth/application/use-cases/oauth-callback/oauth-callback.dto.ts` | DTO recebe `emails` normalizados em vez de `email` |
| Application | `auth/application/use-cases/oauth-callback/oauth-callback.use-case.ts` | RN-01..RN-04; remove `addAuthProvider` por e-mail |
| Application | `auth/application/errors/` | `AccountLinkRequiredError`, `GoogleEmailNotVerifiedError` |
| Common | `common/filters/app-exception.filter.ts` | `ERROR_STATUS_BY_CODE` dos novos códigos |
| Infrastructure | `auth/infrastructure/constants/google-oauth-redirect.constants.ts` (novo) | Códigos de redirect de login e de link centralizados |
| Infrastructure | `auth/infrastructure/strategies/google.strategy.ts` | Normaliza e-mails, devolve payload discriminado |
| Infrastructure | `auth/infrastructure/strategies/google-link.strategy.ts` | Passa a usar a constante centralizada (sem mudar valores) |
| Presentation | `auth/presentation/http/auth.controller.ts` | Callback de login trata falha; `@AllowPendingEmailVerification()` por método |

Sem mudança de schema, migration, evento ou outbox. Nenhum outro módulo muda:
`FindUserByEmailUseCase` e `CreateUserUseCase` de `users` continuam sendo usados
como hoje.

## Contrato Do Use Case

```ts
export interface OAuthCallbackEmail {
  value: string;
  verified: boolean; // true somente quando o Google informou verified === true
}

export interface OAuthCallbackUseCaseDto {
  googleId: string;
  name: string;
  emails: ReadonlyArray<OAuthCallbackEmail>;
}
```

`execute(dto): Promise<User>`:

1. `findByAuthProvider(GOOGLE, googleId)` encontrou → retorna o usuário (RN-01).
2. `email = dto.emails.find(e => e.verified)?.value`; ausente → lança
   `GoogleEmailNotVerifiedError` antes de abrir transação (RN-02).
3. Dentro da transação atual: `findUserByEmailUseCase.execute(email, { manager })`
   encontrou → lança `AccountLinkRequiredError` sem `save` (RN-03); a transação é
   revertida sem efeitos.
4. Caso contrário cria o usuário `PENDING_PROFILE` como hoje (RN-04).

## Erros

| Classe | `code` | HTTP (`ERROR_STATUS_BY_CODE`) |
|---|---|---|
| `AccountLinkRequiredError` | `ACCOUNT_LINK_REQUIRED` | `409 CONFLICT` |
| `GoogleEmailNotVerifiedError` | `GOOGLE_EMAIL_NOT_VERIFIED` | `403 FORBIDDEN` |

Ambos estendem `ApplicationError` (`@/shared/application`), são exportados por
`auth/application/errors/index.ts` e seguem a skill `platform-errors`. No fluxo de
login eles não chegam ao filtro: a strategy os converte em redirect. O mapeamento
HTTP existe para qualquer outro chamador futuro e para manter o catálogo completo.

## Códigos De Redirect

Arquivo novo `auth/infrastructure/constants/google-oauth-redirect.constants.ts`:

```ts
export const GoogleLoginRedirectErrorCode = {
  ACCOUNT_LINK_REQUIRED: 'account_link_required',
  GOOGLE_EMAIL_NOT_VERIFIED: 'google_email_not_verified',
} as const;

export const GoogleLinkRedirectErrorCode = {
  MISSING_STATE: 'missing_state',
  INVALID_STATE: 'invalid_state',
  GOOGLE_PROVIDER_CONFLICT: 'google_provider_conflict',
} as const;

export const GOOGLE_OAUTH_REDIRECT_ERROR_QUERY_PARAM = 'error';
```

Os tipos derivados (`(typeof X)[keyof typeof X]`) substituem a união literal hoje
declarada em `google-link.strategy.ts`. Os valores do link não mudam.

## Strategy De Login

`GoogleStrategy.validate()` passa a devolver `GoogleLoginAuthPayload`:

```ts
export type GoogleLoginAuthPayload =
  | { success: true; user: User }
  | { success: false; errorCode: GoogleLoginRedirectErrorCode };
```

- Normaliza `profile.emails ?? []` para `{ value, verified: e.verified === true }`,
  descartando entradas sem `value`. Não confia em valores truthy não booleanos.
- `AccountLinkRequiredError` → `account_link_required`;
  `GoogleEmailNotVerifiedError` → `google_email_not_verified`; qualquer outro erro
  continua indo para `done(error, false)`.
- Remove a `UnauthorizedException` atual de e-mail ausente (vira RN-02).
- Confirmar no `passport-google-oauth20` instalado que `emails[].verified` vem de
  `email_verified` do userinfo como boolean.

## Controller

`googleAuthCallback` passa a ler `@Req() req.user as GoogleLoginAuthPayload`:

- `success: false` → `res.redirect(url)` com `url = new URL('/auth/callback',
  frontendUrl)` e `searchParams.set(GOOGLE_OAUTH_REDIRECT_ERROR_QUERY_PARAM,
  errorCode)`; não chama `signInUseCase` nem seta cookies.
- `success: true` → fluxo atual com `payload.user`.

`linkGoogleCallback` passa a usar a mesma constante do parâmetro `error`.

### `@AllowPendingEmailVerification()`

Removido da classe `AuthController` e aplicado somente aos handlers da RN-07:
`GET sessions`, `DELETE sessions/:jti`, `POST logout`,
`POST email-verification/resend`, `GET email-verification/resend/status`.
Handlers `@IsPublic()` não precisam do decorator: o
`EmailVerificationStatusGuard` só bloqueia quando há usuário autenticado
pendente. O `refresh` é `@IsPublic()` e autentica no guard de rota, depois dos
guards globais; confirmar por teste que continua funcionando para conta pendente.

### Falha Na Troca Do Código OAuth (RN-08)

Hoje `passport-oauth2` sinaliza `TokenError` (código inválido/expirado/reusado),
`AuthorizationError` (`?error=<código>` do Google) e `InternalOAuthError`
(falha ao chamar o Google) via `strategy.error(err)`. O `AuthGuard` padrão
relança, o `AppExceptionFilter` não conhece essas classes e responde `500` com
`UNHANDLED_HTTP_EXCEPTION` + alerta `CRITICAL`. Já `?error=access_denied`
(consentimento negado) chama `strategy.fail()`, e o `AuthGuard` padrão responde
`401` JSON.

- `GoogleAuthGuard` e `GoogleLinkAuthGuard` sobrescrevem
  `handleRequest(err, user, info, context)`, com a classificação no helper
  `auth/infrastructure/guards/google-oauth-callback-failure.ts`: se `err` é
  instância de uma das três classes de `passport-oauth2`, ou se não há erro nem
  usuário (`strategy.fail()`, registrado como `errorName: 'ProviderRejection'`),
  devolvem o payload de falha `{ success: false, errorCode: 'google_oauth_failed' }`;
  qualquer outro erro segue o comportamento padrão do `AuthGuard`. Tratar
  `!err && !user` como rejeição do provedor é seguro porque as duas strategies
  sempre retornam payload truthy em `validate`.
- `passport-oauth2` e `@types/passport-oauth2` viram dependências diretas
  (mesma versão `1.8.0` já resolvida via `passport-google-oauth20`) para importar
  as classes de erro.
- Código novo em `GoogleLoginRedirectErrorCode` e `GoogleLinkRedirectErrorCode`:
  `GOOGLE_OAUTH_FAILED: 'google_oauth_failed'`.
- Os controllers já redirecionam qualquer payload `success: false`; nenhuma
  mudança de controller além dos tipos.
- O guard registra log `warn` com evento centralizado em
  `ObservabilityLogEvents` (ex.: `GOOGLE_OAUTH_CALLBACK_FAILED`), `flow`
  (`login`/`link`) e o nome da classe do erro; nunca `code`, `state`, query,
  mensagem do Google ou e-mail.
- `GoogleAuthGuard` também protege `GET /auth/google`; ali o Passport redireciona
  antes de `handleRequest`, então o início do fluxo não muda.
- O `state` (login e vínculo) é consumido atomicamente no `verify` do
  `GoogleOAuthStateStore`, antes da troca do `code`; ele queima mesmo se a troca
  falhar depois, então o usuário reinicia o fluxo. Nenhum vínculo ou sessão é
  criado nesses casos. Ver [#170](https://github.com/danzSTK/personal-finance-backend/issues/170)
  e `docs/auth/decisions/google-link-state-in-redis.md`.
- A rejeição sem erro (`!err && !user`) também cobre a rejeição de
  state/cookie/sessão feita pelo store via `fail({ reason })`, com os motivos
  `MissingState`, `InvalidState`, `BrowserMismatch` e `SessionMismatch` (este só no
  vínculo), usados como `errorName` do log. No login o redirect é sempre
  `google_oauth_failed`; no vínculo, `missing_state` (sem `state`) ou
  `invalid_state` (demais motivos).

## Segurança

- Nenhuma sessão é emitida para conta que não tem o `googleId` vinculado, exceto a
  criada na mesma requisição.
- O redirect `account_link_required` só revela existência de conta para quem
  controla uma conta Google com aquele e-mail verificado (o dono do e-mail).
- Sem novos dados em logs, outbox ou BullMQ.

## Testes

- Unit `oauth-callback.use-case.spec.ts` (novo): RN-01 (com e-mail não verificado
  e sem e-mail), RN-02 (sem e-mail, só não verificado, primeiro verificado entre
  vários), RN-03 (status `ACTIVE`, `PENDING_EMAIL_VERIFICATION`,
  `PENDING_PROFILE`, sem `save`), RN-04.
- Unit `google.strategy.spec.ts` (novo): normalização de `verified`, mapeamento dos
  dois erros para payload, repasse de erro desconhecido.
- Unit `auth.controller.spec.ts`: redirect com `error` sem cookies e sem
  `signInUseCase`; sucesso mantém o comportamento.
- E2E (supertest, sem infra): `GoogleAuthGuard` sobrescrito para injetar payload;
  `302` + `Location` + ausência de `Set-Cookie`; conta pendente recebe
  `403 EMAIL_VERIFICATION_REQUIRED` nos endpoints da RN-06 e acesso aos da RN-07.
- Integração (Testcontainers PostgreSQL): cadastro por senha seguido de
  `OAuthCallbackUseCase.execute` com o mesmo e-mail verificado → lança
  `AccountLinkRequiredError` e `auth_providers` permanece só com `EMAIL`.

Seguir `test-suite-governance` para os arquivos novos em `api/test/` e
`docs/tests/`.

## Documentação

- RN-08: `google-login.md`, `link-google-provider.md`, `oauth-google.md`,
  `link-providers.md` e `docs/auth/reference/error-codes.md` listam
  `google_oauth_failed`.
- `docs/auth/flows/google-login.md`: fluxo novo e redirects de erro.
- `docs/auth/decisions/no-automatic-provider-link.md`: incluir o login Google.
- `docs/auth/concepts/auth-provider.md`: se descrever o vínculo por e-mail.
- `docs/integrations/auth/oauth-google.md` e `docs/integrations/auth/link-providers.md`:
  códigos de erro e `403` para conta pendente.
- `docs/security/README.md`: confirmar a regra de não auto-link no login.
- Catálogo de erros em `docs/errors/`: `ACCOUNT_LINK_REQUIRED`,
  `GOOGLE_EMAIL_NOT_VERIFIED`.
