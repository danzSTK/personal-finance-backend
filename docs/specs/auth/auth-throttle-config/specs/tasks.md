---
area: auth
feature: auth-throttle-config
type: spec-tasks
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/183
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Limites De Autenticação Configuráveis

- [x] 1. Design aprovado pelo responsável pelo produto.
- [x] 2. `throttle.config.ts` resolve `auth.signin`/`auth.signup` com defaults de `AUTH_CONSTANTS`.
- [x] 3. `throttle-env.schema.ts` extraído do `config.module.ts`: `THROTTLE_AUTH_*` como inteiros positivos opcionais, com spec.
- [x] 4. `@AuthThrottle` e `AuthThrottlerGuard` como `APP_GUARD`; controller migrado.
- [x] 5. Testes unitários (guard e config) e E2E `auth-throttle.e2e-spec.ts`.
- [x] 6. `docs/tests/e2e/` atualizado (página e índice).
- [x] 7. `.env.exemple`, `docs/configuration.md` e `docs/auth/reference/throttling.md`.
- [x] 8. `docs/deploy.md` (proxy e `real_ip`) e `docs/security/README.md`.
