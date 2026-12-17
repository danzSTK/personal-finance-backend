---
area: platform
feature: swagger-toggle
type: spec-design
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/189
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
---

# Design - Montagem Condicional Do Swagger (`/docs` E `/docs-json`)

## Arquitetura E Camadas Tocadas

- **Configuração (`api/src/config/config.module.ts` e `api/src/config/app.config.ts`):**
  - No schema Joi de `config.module.ts`: adicionar `SWAGGER_ENABLED: Joi.boolean().truthy('true').falsy('false').optional()`.
  - Em `api/src/config/app.config.ts`: resolver `swaggerEnabled`:
    - Se `process.env.SWAGGER_ENABLED !== undefined`: `process.env.SWAGGER_ENABLED === 'true'`
    - Senão: `nodeEnv === AppStatus.DEVELOPMENT` (`true` em `development`, `false` em `production` e `test`).
- **Bootstrap modularizado (`api/src/app/api/swagger.setup.ts` + `api/src/main.ts`):**
  - Extrair função `configureSwagger(app: INestApplication, enabled: boolean): void` em `api/src/app/api/swagger.setup.ts` contendo a configuração `DocumentBuilder` + `SwaggerModule.setup('docs', app, document)` quando `enabled === true` (no-op quando `false`).
  - Em `api/src/main.ts`: obter `const appConfiguration = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);` e invocar `configureSwagger(app, appConfiguration.swaggerEnabled);`.
  - Benefício: os testes E2E chamam a mesma função `configureSwagger(...)` do bootstrap real, garantindo paridade 1:1 sem duplicar setup.

## Estratégia De Testes

- **Unitários (`api/src/config/app-config-swagger.spec.ts` ou ampliação de `config` specs):**
  - Default `false` em `production` e `test`, `true` em `development`.
  - Override explícito `SWAGGER_ENABLED=true` / `SWAGGER_ENABLED=false`.
  - Rejeição de `SWAGGER_ENABLED=invalid` no schema Joi.
- **E2E (`api/test/swagger.e2e-spec.ts`):**
  - App iniciada com `configureSwagger(app, false)`: `GET /docs` → `404`, `GET /docs-json` → `404`, `GET /docs-yaml` → `404`.
  - App iniciada com `configureSwagger(app, true)`: `GET /docs-json` → `200` com `openapi` e título `Danfy API`; `GET /docs` (seguindo redirect ou `/docs/`) → `200` HTML.

## Impacto Documental

- `.env.exemple`: adicionar `# SWAGGER_ENABLED=true` na seção `# SOMENTE API` -> `# HTTP e URL pública` explicando o default (`true` em `development`, `false` em `production`/`test`).
- `docs/configuration.md`: adicionar linha na tabela de `Somente API` e atualizar contagem auditada (`99` → `100` variáveis).
- `docs/security/README.md` (§9): registrar decisão explícita de manter Swagger desabilitado em produção por padrão (`SWAGGER_ENABLED=false`); caso habilitado temporariamente em homologação/produção, exigir proteção na borda.
- `docs/tests/e2e/README.md` e `docs/tests/e2e/swagger.md`.
