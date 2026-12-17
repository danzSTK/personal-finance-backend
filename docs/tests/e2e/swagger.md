# `swagger.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/swagger.e2e-spec.ts`
- Categoria: E2E de contrato HTTP da montagem condicional do Swagger.
- Objetivo: comprovar que `configureSwagger(app, enabled)` não registra rotas
  OpenAPI nem invoca `SwaggerModule.createDocument`/`SwaggerModule.setup` quando
  desabilitado (`404` em `/docs`, `/docs/`, `/docs-json` e `/docs-yaml`), e
  expõe a interface HTML e os documentos OpenAPI JSON/YAML (`200`) quando
  habilitado.
- Fora de escopo: bootstrap completo do `ApiModule`, banco, cache e validação
  Joi de `SWAGGER_ENABLED` (coberta pelo unitário
  `api/src/config/app-config-swagger.spec.ts`).

## Comportamentos comprovados

- Com `configureSwagger(app, false)`:
  - `SwaggerModule.createDocument` e `SwaggerModule.setup` não são chamados;
  - `GET /` continua respondendo `200`;
  - `GET /docs`, `GET /docs/`, `GET /docs-json` e `GET /docs-yaml` respondem
    `404`.
- Com `configureSwagger(app, true)`:
  - `GET /docs-json` responde `200` com documento OpenAPI contendo `openapi`,
    `info.title` (`Finance App API`), `info.version` (`1.0`) e rota `/`;
  - `GET /docs` (seguindo redirecionamento para `/docs/`) responde `200` com
    HTML do Swagger UI (`Content-Type: text/html`);
  - `GET /docs-yaml` responde `200` com documento OpenAPI em YAML.

## Composição

- Componentes reais: `configureSwagger`, `SwaggerModule`, `DocumentBuilder`,
  `ApiController`, `@nestjs/testing` e Supertest sobre aplicação HTTP Express
  local.
- Componentes mockados: nenhum (apenas spies de observação sobre
  `SwaggerModule.createDocument` e `SwaggerModule.setup` no cenário
  desabilitado, restaurados em `afterEach`).

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| Nenhuma     | —      | —               | Não         |

- Docker: não utiliza.
- Rede externa: não utiliza.
- Credenciais reais: não utiliza.
- Portas: porta efêmera em memória via Supertest.

## Isolamento e cleanup

Cada caso cria sua própria aplicação NestJS isolada via `createApp(...)`,
restaura spies com `jest.restoreAllMocks()` e encerra a aplicação em
`afterEach` mesmo em caso de falha.

## Execução

```bash
# Diagnóstico direcionado
npm run test:e2e -- --runTestsByPath test/swagger.e2e-spec.ts

# Validação agregada obrigatória
npm run test:e2e
```

- Job de CI: `Unit and E2E tests`.
- Falhas de ambiente conhecidas: nenhuma.

## Quando atualizar

Atualizar esta página quando mudarem o caminho de montagem do Swagger (`/docs`),
os metadados do `DocumentBuilder` (`Finance App API`), a assinatura de
`configureSwagger` ou qualquer dependência da suíte.
