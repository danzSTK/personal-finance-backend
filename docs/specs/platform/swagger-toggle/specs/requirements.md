---
area: platform
feature: swagger-toggle
type: spec-requirements
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/189
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../configuration.md
  - ../../../../security/README.md
  - ../../../../getting-started.md
---

# Requirements - Montagem Condicional Do Swagger (`/docs` E `/docs-json`)

## Estado De Aprovação

Aprovada pelo responsável pelo produto em 2026-12-17. Cobre a issue `#189`.

## Contexto

- `api/src/main.ts` monta `SwaggerModule.setup('docs', app, document)` incondicionalmente em qualquer ambiente, incluindo produção.
- Como o Swagger é registrado diretamente no adaptador HTTP Express, `/docs`, `/docs-json` e `/docs-yaml` ficam fora dos `APP_GUARD`s globais e do rate limit, expondo o inventário completo da API sem autenticação.

## Escopo

- Adicionar flag `SWAGGER_ENABLED` validada pelo schema Joi em `api/src/config/config.module.ts` e exposta via `appConfig` (`ConfigService`), com default fail-closed (`false`) em `production` e `test`, e `true` em `development`.
- Montar o Swagger no bootstrap da API apenas quando `appConfig.swaggerEnabled === true`.
- Cobrir ambos os estados (`enabled` e `disabled`) com teste E2E dedicado e registrar a decisão em `docs/security/README.md` (§9), `docs/configuration.md` e `.env.exemple`.

## Fora De Escopo

- Adicionar autenticação HTTP Basic/JWT sobre `/docs` em produção (a decisão para produção é manter o Swagger desabilitado).

## Requisitos

- **R1.** `WHEN` `SWAGGER_ENABLED` for omitida e `NODE_ENV=production`, `THE SYSTEM SHALL` manter o Swagger desabilitado (`swaggerEnabled = false`).
- **R2.** `WHEN` `SWAGGER_ENABLED` for omitida e `NODE_ENV=development`, `THE SYSTEM SHALL` manter o Swagger habilitado (`swaggerEnabled = true`) para preservar a experiência de desenvolvimento local.
- **R3.** `WHEN` `SWAGGER_ENABLED` for omitida e `NODE_ENV=test`, `THE SYSTEM SHALL` manter o Swagger desabilitado (`swaggerEnabled = false`).
- **R4.** `WHEN` `SWAGGER_ENABLED` for definida explicitamente (`true` ou `false`), `THE SYSTEM SHALL` respeitar o valor validado pelo Joi; valores inválidos (não booleanos) devem falhar no boot.
- **R5.** `WHEN` o Swagger estiver desabilitado, `THE SYSTEM SHALL` não chamar `SwaggerModule.createDocument` nem `SwaggerModule.setup`, respondendo `404` para `GET /docs`, `GET /docs-json` e `GET /docs-yaml`.
- **R6.** `WHEN` o Swagger estiver habilitado, `THE SYSTEM SHALL` responder `200` (ou redirect para `/docs/` + `200`) em `GET /docs` e `200` JSON OpenAPI em `GET /docs-json`.
- **R7.** `THE SYSTEM SHALL` ler a configuração exclusivamente via `appConfig` (`ConfigService`), nunca via `process.env` direto no bootstrap; o processo `worker` não deve exigir `SWAGGER_ENABLED`.
- **R8.** `THE SYSTEM SHALL` registrar a variável em `.env.exemple` e `docs/configuration.md` (atualizando a contagem da auditoria de variáveis) e registrar a decisão de desabilitação em produção em `docs/security/README.md` (§9).

## Casos Limite

- `PROCESS_ROLE=worker` continua iniciando normalmente sem definir `SWAGGER_ENABLED`.
- `api/test/fixtures/container-smoke.env` (`NODE_ENV=test`) continua funcionando sem exigir `SWAGGER_ENABLED`.

## Critérios De Aceite

- Teste unitário de configuração provando defaults por `NODE_ENV`, override explícito `true`/`false` e rejeição de valor inválido no boot.
- Teste E2E (`api/test/swagger.e2e-spec.ts`) provando `404` em `/docs` e `/docs-json` quando desabilitado e `200` quando habilitado.
- `.env.exemple`, `docs/configuration.md` (incluindo contagem auditada), `docs/security/README.md` (§9) e `docs/tests/e2e/` atualizados.
