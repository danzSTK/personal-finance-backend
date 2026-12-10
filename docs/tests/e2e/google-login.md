# `google-login.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/google-login.e2e-spec.ts`
- Categoria: E2E
- Objetivo: comprovar o contrato HTTP do callback de login Google (redirect de
  falha sem cookies, redirect de sucesso com cookies de sessão) e o controle de
  acesso de contas `PENDING_EMAIL_VERIFICATION` sobre as rotas do `AuthController`.
- Fora de escopo: OAuth real com o Google, `GoogleStrategy`, persistência
  PostgreSQL, Redis e emissão real de JWT.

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

## Composição

- Componentes reais: `AuthController`, decorators, `EmailVerificationStatusGuard`
  (registrado como `APP_GUARD`), `ValidationPipe`, `cookie-parser` e
  `AppExceptionFilter`.
- Componentes mockados: casos de uso e serviços do controller; `GoogleAuthGuard`
  (injeta o payload da estratégia em `req.user`), `JwtRefreshGuard`,
  `GoogleLinkInitAuthGuard` e `PasswordChangeCostGuard`; a autenticação JWT é
  substituída por um middleware que injeta `req.user` e `req.authToken`.

## Dependências de execução

| Dependência | Versão | Provisionamento   | Obrigatória |
| ----------- | ------ | ----------------- | ----------- |
| Node.js     | 24     | ambiente local/CI | sim         |

- Docker: não.
- Rede externa: não.
- Credenciais reais: não.
- Portas: servidor NestJS efêmero do Supertest.

## Isolamento e cleanup

Cada teste cria uma aplicação NestJS e usuários sintéticos com UUID. `afterEach`
fecha a aplicação; nenhum dado persistente é criado.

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
erro de redirect, a lista de rotas com `@AllowPendingEmailVerification()` ou o
comportamento do `EmailVerificationStatusGuard`.
