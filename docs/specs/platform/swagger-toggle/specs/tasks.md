---
area: platform
feature: swagger-toggle
type: spec-tasks
status: current
last_reviewed: 2026-12-17
issue: https://github.com/danzSTK/personal-finance-backend/issues/189
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Montagem Condicional Do Swagger (`/docs` E `/docs-json`)

- [x] 1. Adicionar `SWAGGER_ENABLED` ao schema Joi em `api/src/config/config.module.ts` e expor `swaggerEnabled` em `api/src/config/app.config.ts`.
- [x] 2. Extrair `configureSwagger(app, enabled)` em `api/src/app/api/swagger.setup.ts` e chamá-la em `api/src/main.ts` lendo `appConfig` via `app.get(appConfig.KEY)`.
- [x] 3. Criar testes unitários de configuração e suíte E2E `api/test/swagger.e2e-spec.ts` cobrindo habilitado e desabilitado (`/docs`, `/docs-json`, `/docs-yaml`).
- [x] 4. Atualizar `.env.exemple`, `docs/configuration.md` (incluindo auditoria de contagem), `docs/security/README.md` (§9) e `docs/tests/e2e/`.
