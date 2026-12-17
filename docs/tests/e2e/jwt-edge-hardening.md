# `jwt-edge-hardening.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/jwt-edge-hardening.e2e-spec.ts`
- Categoria: E2E de contrato HTTP da borda de autenticação JWT.
- Objetivo: validar o comportamento completo de `JwtAuthGuard`, `JwtStrategy`,
  `JwtRefreshStrategy`, `AppExceptionFilter` e `cookieParser` na invalidação
  seletiva de cookies, validação da claim `typ` e `HS256`, preservação de erros
  `503 DATABASE_UNAVAILABLE` e telemetria Zero-PII (`auth_jwt_rejected_total` e
  `AUTH_JWT_REJECTED`).
- Fora de escopo: PostgreSQL, Redis, rotação atômica de sessão e worker reais.

## Comportamentos comprovados

- token malformado (`MALFORMED_TOKEN`), assinatura/algoritmo/emissor inválidos
  (`INVALID_SIGNATURE`), `typ` trocado (`INVALID_TOKEN_TYPE`) e claim obrigatória
  ausente (`MISSING_REQUIRED_CLAIM`) retornam `401`, limpam `accessToken`
  (`Path=/`) e `refreshToken` (`Path=/auth`) com `HttpOnly` e `SameSite=Lax`,
  incrementam `auth_jwt_rejected_total` e emitem `AUTH_JWT_REJECTED` sem PII;
- revogação definitiva (`TOKEN_REVOKED`, `CREDENTIAL_VERSION_MISMATCH`) retorna
  `401`, limpa ambos os cookies e incrementa a métrica sem log anômalo;
- expiração normal (`TOKEN_EXPIRED`) e ausência/whitespace de cookie
  (`MISSING_TOKEN`) retornam `401` sem limpar `refreshToken`, mantendo
  `POST /auth/refresh` operacional;
- `POST /auth/refresh` rejeita access token (`typ: 'access'`) enviado no cookie
  de refresh;
- rotas `@IsPublic()` e requisições autenticadas válidas (incluindo tokens
  legados sem `typ` durante `DB-COMPAT-008`) não emitem `Set-Cookie` nem
  telemetria de rejeição;
- falhas de indisponibilidade de banco durante `JwtStrategy.validate` propagam
  `503 DATABASE_UNAVAILABLE` sem limpar cookies nem mascarar como `401`.

## Composição e dependências

Usa `JwtModule`, `PassportModule`, `JwtStrategy`, `JwtRefreshStrategy`,
`JwtAuthGuard` (via `APP_GUARD`), `JwtRefreshGuard`, `AppExceptionFilter`,
`cookieParser` e Supertest reais sobre um controller mínimo de teste.
`FindUserByIdUseCase`, `IUserRepository`, `ISessionRepository` e
`METRICS_RECORDER` são mockados. Não usa Docker, rede ou credenciais reais.

## Isolamento e execução

A aplicação e os mocks são recriados por teste e fechados em `afterEach`.

```bash
npm run test:e2e -- --runTestsByPath test/jwt-edge-hardening.e2e-spec.ts
npm run test:e2e
```

Job de CI: `Unit and E2E tests`.

## Quando atualizar

Atualizar quando a taxonomia `JwtAuthRejectionReason`, a política de limpeza de
cookies em `JwtAuthGuard`, a tolerância `DB-COMPAT-008` da claim `typ`, ou o
contrato de métrica/log `AUTH_JWT_REJECTED` mudarem.
