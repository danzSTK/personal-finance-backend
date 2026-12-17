---
area: auth
feature: jwt-edge-hardening-and-observability
type: spec-design
status: current
issues:
  - https://github.com/danzSTK/personal-finance-backend/issues/67
  - https://github.com/danzSTK/personal-finance-backend/issues/68
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
---

# Design - Invalidação De Cookies E Observabilidade Na Borda JWT

## Arquitetura E Camadas Tocadas

- **Helper centralizado de cookies (`api/src/common/utils/auth-cookies.util.ts`):**
  - `setAccessTokenCookie(res, accessToken)`
  - `setRefreshTokenCookie(res, refreshToken)`
  - `clearAccessTokenCookie(res)`
  - `clearRefreshTokenCookie(res)`
  - `clearAuthCookies(res)`
  - Todas as funções usam `AUTH_CONSTANTS.cookies` (`httpOnly: true`, `secure`, `sameSite`, `path: '/'` para access e `path: '/auth'` para refresh).
  - Reutilizado por `AuthController` (substituindo os 4 métodos privados em `auth.controller.ts:719-747`) e por `JwtAuthGuard`. Como é utilitário puro, não altera os construtores nem quebra testes existentes de `AuthController`.
- **Taxonomia tipada e exceção interna (`api/src/shared/auth/jwt-auth-rejection.ts`):**
  - Enum/constante `JwtAuthRejectionReason`:
    - `MISSING_TOKEN = 'missing_token'`
    - `TOKEN_EXPIRED = 'token_expired'`
    - `TOKEN_NOT_ACTIVE = 'token_not_active'`
    - `MALFORMED_TOKEN = 'malformed_token'`
    - `INVALID_SIGNATURE = 'invalid_signature'`
    - `INVALID_TOKEN_TYPE = 'invalid_token_type'`
    - `MISSING_REQUIRED_CLAIM = 'missing_required_claim'`
    - `TOKEN_REVOKED = 'token_revoked'`
    - `CREDENTIAL_VERSION_MISMATCH = 'credential_version_mismatch'`
    - `USER_NOT_FOUND = 'user_not_found'`
    - `USER_BLOCKED = 'user_blocked'`
    - `UNKNOWN = 'unknown'`
  - Classe `JwtAuthRejectionException extends UnauthorizedException` carregando `readonly reason: JwtAuthRejectionReason` (mantém o corpo HTTP padrão `401 UNAUTHORIZED` via `AppExceptionFilter`, sem expor `reason` ao cliente).
  - Função pura `shouldClearAuthCookies(reason: JwtAuthRejectionReason): boolean`:
    - `true` para: `MALFORMED_TOKEN`, `INVALID_SIGNATURE`, `INVALID_TOKEN_TYPE`, `MISSING_REQUIRED_CLAIM`, `TOKEN_REVOKED`, `CREDENTIAL_VERSION_MISMATCH`, `USER_NOT_FOUND`, `USER_BLOCKED`.
    - `false` para: `MISSING_TOKEN`, `TOKEN_EXPIRED`, `TOKEN_NOT_ACTIVE`, `UNKNOWN`.
  - Função pura `isAnomalousJwtRejection(reason: JwtAuthRejectionReason): boolean`:
    - `true` para: `MALFORMED_TOKEN`, `INVALID_SIGNATURE`, `INVALID_TOKEN_TYPE`, `MISSING_REQUIRED_CLAIM`.
  - Classificador único `classifyJwtAuthFailure(err: unknown, info: unknown, hasAccessTokenCookie: boolean): JwtAuthRejectionReason`:
    1. Se `err instanceof JwtAuthRejectionException` → retorna `err.reason` (sem depender de texto!).
    2. Se `!hasAccessTokenCookie` → `MISSING_TOKEN`.
    3. Se `info` tiver `name === 'TokenExpiredError'` (ou `instanceof TokenExpiredError`) → `TOKEN_EXPIRED`.
    4. Se `info` tiver `name === 'NotBeforeError'` (ou `instanceof NotBeforeError`) → `TOKEN_NOT_ACTIVE`.
    5. Se `info` tiver `name === 'JsonWebTokenError'` → distingue `MALFORMED_TOKEN` (ex.: `jwt malformed`, `invalid token`, `Unexpected token`) de `INVALID_SIGNATURE` (`invalid signature`, `invalid algorithm`, `jwt issuer invalid`, etc.) encapsulado exclusivamente neste adaptador do `jsonwebtoken`.
    6. Fallback → `UNKNOWN`.
- **Strategy (`api/src/modules/auth/infrastructure/strategies/jwt.strategy.ts`):**
  - Em `validate(request, payload)`, lança `JwtAuthRejectionException` com o `reason` exato:
    - `payload.typ !== undefined && payload.typ !== JwtTokenType.ACCESS` → `INVALID_TOKEN_TYPE`
    - `!payload.jti || !payload.sub` → `MISSING_REQUIRED_CLAIM`
    - blacklisted → `TOKEN_REVOKED`
    - `credentialVersion === null || (payload.credentialVersion ?? 1) !== credentialVersion` → `CREDENTIAL_VERSION_MISMATCH`
    - `!user` → `USER_NOT_FOUND`
    - `user.status === UserStatus.BLOCKED` → `USER_BLOCKED`
- **Guard global (`api/src/shared/guards/jwt-auth.guard.ts`):**
  - Injeta `Reflector` + `@Optional() @Inject(METRICS_RECORDER) private readonly metricsRecorder?: IMetricsRecorder`.
  - Sobrescreve `handleRequest<TUser>(err, user, info, context)`:
    - Se `!err && user` → retorna `user`.
    - Se `err` for erro de infraestrutura/banco (`isDatabaseUnavailableError(err)`) ou não-`UnauthorizedException` inesperada (ex.: erro de rede/Postgres durante `validate`), **propaga `err` sem limpar cookies e sem mascarar como `401`** (preservando `503 DATABASE_UNAVAILABLE`!).
    - Classifica via `classifyJwtAuthFailure(err, info, hasNonEmptyAccessTokenCookie(req))`.
    - Se `shouldClearAuthCookies(reason)` → chama `clearAuthCookies(res)`.
    - Registra métrica: `this.metricsRecorder?.incrementCounter(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, { reason, tokenKind: 'access' })`.
    - Se `isAnomalousJwtRejection(reason)` → passa pelo limitador de log em memória (`JwtRejectionLogRateLimiter`, ex.: máx. 10 logs por janela de 60s por `reason`) e emite `logger.warn({ event: ObservabilityLogEvents.AUTH_JWT_REJECTED, reason, tokenKind: 'access', ...(suppressed > 0 ? { suppressedCount: suppressed } : {}) })`.
    - Lança `err instanceof UnauthorizedException ? err : new UnauthorizedException()`.
- **Controller (`api/src/modules/auth/presentation/http/auth.controller.ts`):**
  - Substituir métodos privados de cookie pelo helper centralizado `auth-cookies.util.ts`.
  - Em `changePassword`: ler `const sessionId = request.authToken.jti;` removendo a checagem defensiva inalcançável (já garantida por `JwtStrategy` antes do controller).
- **Observabilidade (`api/src/shared/observability/constants/observability.constants.ts`):**
  - Adicionar `AUTH_JWT_REJECTED: 'AUTH_JWT_REJECTED'` em `ObservabilityLogEvents`.
  - Adicionar `AUTH_JWT_REJECTED_TOTAL: 'auth_jwt_rejected_total'` em `ObservabilityMetricNames` (ou nova constante exportada).

## Proteção Contra Erros De Infraestrutura E Amplificação

- **Indisponibilidade de PostgreSQL/Redis durante `JwtStrategy.validate`:** se `userRepository` ou `sessionRepository` lançar erro de conexão/indisponibilidade (que não é `UnauthorizedException`), `JwtAuthGuard.handleRequest` NÃO limpa cookies nem converte para `401`, deixando o `AppExceptionFilter` retornar `503 DATABASE_UNAVAILABLE` (ou `500` conforme contrato).
- **Zero-PII garantido:** payload do log `AUTH_JWT_REJECTED` contém **apenas** `{ event, reason, tokenKind, suppressedCount? }`; labels da métrica contêm **apenas** `{ reason, tokenKind }`.
- **Proteção contra flood de logs:** janela fixa em memória por `reason` (`Map<JwtAuthRejectionReason, { windowStartMs, emitted, suppressed }>`), máx. `10` emissões a cada `60_000 ms` por categoria (cardinalidade máxima do `Map` = 4 categorias anômalas = memória constante O(1)).

## Estratégia De Testes

- **Unitários:**
  - `api/src/shared/auth/jwt-auth-rejection.spec.ts`: todas as categorias do classificador, `shouldClearAuthCookies`, `isAnomalousJwtRejection` e o rate limiter de logs (incluindo contagem de suprimidos sob burst).
  - `api/src/shared/guards/jwt-auth.guard.spec.ts`: limpeza de cookies por categoria, preservação de `refreshToken` em expiração/ausência, propagação de erros de banco sem limpar cookies, métrica e log Zero-PII sem `token`/`jti`/`userId`/`email`/`ip`/`userAgent`.
  - `api/src/common/utils/auth-cookies.util.spec.ts`: coerência entre atributos de `cookie` e `clearCookie`.
- **E2E (`api/test/jwt-edge-hardening.e2e-spec.ts`):**
  - Token malformado → `401` + 2 `Set-Cookie` limpando `accessToken` e `refreshToken` + métrica `malformed_token` + log `AUTH_JWT_REJECTED`.
  - Assinatura inválida → `401` + 2 `Set-Cookie` + métrica `invalid_signature`.
  - `typ: 'refresh'` enviado como access token → `401` + 2 `Set-Cookie` + métrica `invalid_token_type`.
  - Token assinado sem `jti` → `401` + 2 `Set-Cookie` + métrica `missing_required_claim`.
  - Token revogado / `credentialVersion` divergente → `401` + 2 `Set-Cookie` + métrica `token_revoked` / `credential_version_mismatch`.
  - Access token expirado + refresh token válido → `401` **sem** `Set-Cookie` apagando `refreshToken` + `POST /auth/refresh` continua funcionando + métrica `token_expired` sem log `AUTH_JWT_REJECTED`.
  - Rota pública e requisição autenticada válida → nenhum `Set-Cookie` de limpeza.

## Impacto Documental

- `docs/platform/observability/concepts/metrics-and-alerts.md` e `docs/platform/observability/README.md`: registrar métrica `auth_jwt_rejected_total`, evento `AUTH_JWT_REJECTED`, tabela de categorias e orientação inicial de investigação.
- `docs/auth/concepts/session-state.md` e `docs/security/README.md`: registrar política centralizada de limpeza de cookies na borda JWT.
- `docs/tests/e2e/README.md` e `docs/tests/e2e/jwt-edge-hardening.md` (conforme `test-suite-governance`).
