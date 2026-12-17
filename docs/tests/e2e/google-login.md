# `google-login.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/google-login.e2e-spec.ts`
- Categoria: E2E
- Objetivo: comprovar o contrato HTTP do callback de login Google (redirect de
  falha sem cookies, redirect de sucesso com cookies de sessão), o controle de
  acesso de contas `PENDING_EMAIL_VERIFICATION` sobre as rotas do `AuthController` e
  a proteção dos fluxos OAuth do Google (login e vínculo) com `state` ligado ao
  navegador e PKCE, usando os guards e strategies reais.
- Fora de escopo: OAuth real com o Google (token endpoint e perfil são stubados),
  persistência PostgreSQL, Redis real (fake em memória; ver a suíte de integração
  [google-oauth-state-redis](../integration/google-oauth-state-redis.md)) e emissão
  real de sessão (`SignInUseCase` mockado).

## Comportamentos comprovados

- `GET /auth/google/callback` com falha (`account_link_required` ou
  `google_email_not_verified`) responde `302` para
  `<frontendUrl>/auth/callback?error=<código>`, sem `Set-Cookie` e sem chamar
  `SignInUseCase`.
- Com sucesso, responde `302` para `<frontendUrl>/auth/callback` com os cookies
  HTTP-only `accessToken` e `refreshToken` e abre a sessão pelo `SignInUseCase`.
- Usuário `PENDING_EMAIL_VERIFICATION` recebe `403 EMAIL_VERIFICATION_REQUIRED`
  em `GET /auth/providers/link/google`, `POST /auth/providers/link/email`,
  `POST /auth/password/change` e `GET /auth/password/change/status`.
- O mesmo usuário alcança `GET /auth/sessions`, `DELETE /auth/sessions/:jti`,
  `POST /auth/logout`, `POST /auth/email-verification/resend`,
  `GET /auth/email-verification/resend/status` e `POST /auth/refresh`.
- Usuário `ACTIVE` não recebe `403` nas rotas restritas.
- `GET /auth/google` e `GET /auth/providers/link/google` redirecionam com `state`,
  `code_challenge` e `code_challenge_method=S256` e definem o cookie de `state`
  (`HttpOnly`, `SameSite=Lax`, `Path` do callback, 10 min); o vínculo exige sessão.
- Fluxo legítimo (mesmo navegador, mesmo usuário): o `code_verifier` enviado ao
  Google corresponde ao `code_challenge` e a sessão/vínculo é criada.
- Callback de login sem cookie de `state`, com cookie diferente, com `state` de
  outro navegador, desconhecido ou reutilizado: `302` para
  `/auth/callback?error=google_oauth_failed`, sem cookies de sessão, sem troca do
  código e sem `SignInUseCase`; sem cookie nenhum `Set-Cookie` é emitido.
- Callback de vínculo com `state` do usuário A e sessão do usuário B, sem sessão,
  sem cookie de `state`, com cookie diferente ou `state` reutilizado:
  `error=invalid_state`; sem `state`: `error=missing_state`; nada é vinculado.
- Callback de vínculo sem `code` nem `error` não inicia nova autorização.
- Falhas do token endpoint (`TokenError`, `InternalOAuthError`) e `error=` do Google
  viram redirect `google_oauth_failed`, sem `500` e sem vazar `code`/`state` em log.

## Composição

- Componentes reais: `AuthController`, decorators, `EmailVerificationStatusGuard`
  (registrado como `APP_GUARD`), `ValidationPipe`, `cookie-parser` e
  `AppExceptionFilter`. No bloco de OAuth: `GoogleAuthGuard`, `GoogleLinkAuthGuard`,
  `GoogleLinkInitAuthGuard`, `GoogleStrategy`, `GoogleLinkStrategy`,
  `GoogleOAuthStateStore`, `JwtAuthGuard`/`JwtStrategy` (JWT assinado de verdade) e
  `passport-oauth2`.
- Componentes mockados: casos de uso e serviços do controller; no bloco de
  contratos de redirect, `GoogleAuthGuard` (injeta o payload da estratégia em
  `req.user`), `JwtRefreshGuard`, `GoogleLinkInitAuthGuard` e
  `PasswordChangeCostGuard`, com um middleware que injeta `req.user` e
  `req.authToken`; no bloco de OAuth, `RedisService` (fake em memória), token
  endpoint e perfil do Google, repositórios usados pelo `JwtStrategy` e
  `PasswordChangeCostGuard`.

## Dependências de execução

| Dependência | Versão | Provisionamento   | Obrigatória |
| ----------- | ------ | ----------------- | ----------- |
| Node.js     | 24     | ambiente local/CI | sim         |

- Docker: não (Redis é fake em memória).
- Rede externa: não.
- Credenciais reais: não.
- Portas: servidor NestJS efêmero do Supertest.

## Isolamento e cleanup

Cada teste cria uma aplicação NestJS, um Redis fake em memória e usuários
sintéticos com UUID. `afterEach` fecha a aplicação; nenhum dado persistente é criado.

## Execução

```bash
# Diagnóstico direcionado
npx jest --config ./test/jest-e2e.json --runInBand google-login.e2e-spec.ts

# Validação agregada obrigatória
npm run test:e2e -- --runInBand
```

- Job de CI: `Unit and E2E tests`.
- Falhas de ambiente conhecidas: nenhuma dependência externa.

## Quando atualizar

Atualizar esta página quando mudarem o redirect do callback Google, os códigos de
erro de redirect, o `state`/PKCE/cookie dos fluxos OAuth do Google, a lista de rotas com `@AllowPendingEmailVerification()` ou o
comportamento do `EmailVerificationStatusGuard`.
