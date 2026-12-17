---
area: auth
feature: jwt-edge-hardening-and-observability
type: spec-tasks
status: current
last_reviewed: 2026-12-17
issues:
  - https://github.com/danzSTK/personal-finance-backend/issues/67
  - https://github.com/danzSTK/personal-finance-backend/issues/68
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Invalidação De Cookies E Observabilidade Na Borda JWT

- [x] 1. Criar `api/src/common/utils/auth-cookies.util.ts` (gravação e limpeza coerentes usando `AUTH_CONSTANTS.cookies`) e migrar `AuthController` para utilizá-lo.
- [x] 2. Criar `api/src/shared/auth/jwt-auth-rejection.ts` (enum `JwtAuthRejectionReason`, `JwtAuthRejectionException`, classificador único, `shouldClearAuthCookies`, `isAnomalousJwtRejection` e `JwtRejectionLogRateLimiter`).
- [x] 3. Registrar `ObservabilityLogEvents.AUTH_JWT_REJECTED` e constante de métrica `auth_jwt_rejected_total` em `api/src/shared/observability/constants/observability.constants.ts`.
- [x] 4. Atualizar `JwtStrategy` para lançar `JwtAuthRejectionException` tipada em cada causa de rejeição (integrada à checagem de `typ` da `#175`).
- [x] 5. Atualizar `JwtAuthGuard` (`handleRequest`) para classificar falhas, limpar cookies conforme a política, emitir métrica de baixa cardinalidade e log estruturado com rate limiting em memória, preservando erros não-`UnauthorizedException` (ex.: `503 DATABASE_UNAVAILABLE`).
- [x] 6. Remover a checagem defensiva inalcançável de `!sessionId` em `AuthController.changePassword`.
- [x] 7. Criar testes unitários (`auth-cookies.util.spec.ts`, `jwt-auth-rejection.spec.ts`, `jwt-auth.guard.spec.ts`) e E2E (`api/test/jwt-edge-hardening.e2e-spec.ts`), verificando Zero-PII e proteção contra amplificação de logs.
- [x] 8. Atualizar documentação em `docs/platform/observability/`, `docs/auth/`, `docs/security/README.md` e `docs/tests/e2e/`.
