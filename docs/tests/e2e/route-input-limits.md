# `route-input-limits.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/route-input-limits.e2e-spec.ts`
- Categoria: E2E
- Objetivo: validar na borda HTTP que parâmetros de rota `:id` não-UUID de `accounts` e `categories`, `page` acima do máximo em `GET /transactions` e `GET /categories`, e `sortOrder` acima do máximo da coluna `integer` em `POST`/`PATCH /categories` respondem `400` antes de chegar a qualquer caso de uso ou ao PostgreSQL, sem acionar `OperationalAlertService`.
- Fora de escopo: a regra de domínio equivalente (`Category.validateSortOrder`, coberta por teste unitário), a validação de `page` em `GET /fiscal-notes` (DTO coberto por teste unitário) e a persistência real.

## Comportamentos comprovados

- `PATCH /accounts/:id`, `PATCH /accounts/:id/archive`, `/unarchive`, `/default`, `GET /categories/:id`, `PATCH /categories/:id`, `PATCH /categories/:id/archive`, `/unarchive`, `DELETE /categories/:id` e `POST /categories/:id/delete-with-merge` com `:id` não-UUID retornam `400 BAD_REQUEST` (`ParseUUIDPipe`), sem chamar nenhum caso de uso e sem chamar `OperationalAlertService.notify`;
- `GET /transactions` e `GET /categories` com `page` acima de `10000` (e com `1e18`) retornam `400 VALIDATION_ERROR` sem chamar o caso de uso; `page = 10000` é encaminhado normalmente;
- `POST /categories` e `PATCH /categories/:id` com `sortOrder > 2147483647` retornam `400 VALIDATION_ERROR` sem chamar o caso de uso; `sortOrder = 2147483647` é encaminhado normalmente.

## Composição

- Componentes reais: aplicação NestJS, `AccountsController`, `CategoriesController`, `TransactionsController`, DTOs de entrada, `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`, `createValidationException`), `AppExceptionFilter`, roteamento HTTP e Supertest.
- Componentes mockados: todos os casos de uso injetados nos controllers, `AccountTemplateResponseAssembler`, `OperationalAlertService` (apenas `notify`, para provar que não é chamado) e `TestSessionGuard` (guard sintético registrado como `APP_GUARD`).

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| Nenhuma externa | — | processo Jest/Nest em memória | — |

- Docker: não.
- Rede externa: não.
- Credenciais reais: não.
- Portas: porta efêmera em memória gerenciada pelo Supertest.

## Isolamento e cleanup

Mocks limpos em `beforeEach` (`jest.clearAllMocks()`); não depende de ordem de execução nem de variáveis de ambiente locais, e encerra a aplicação NestJS em `afterAll` (`app.close()`).

## Execução

```bash
# Diagnóstico direcionado
npm run test:e2e -- route-input-limits.e2e-spec.ts

# Validação agregada obrigatória
npm run test:e2e
```

- Job de CI: `Unit and E2E tests`.
- Falhas de ambiente conhecidas: nenhuma específica além de build/dependências Node padrão.

## Quando atualizar

Atualizar esta página quando mudarem as rotas com `:id` de `accounts`/`categories`, os limites `CATEGORY_LIST_MAX_PAGE`, `TRANSACTION_LIST_MAX_PAGE` ou `CATEGORY_SORT_ORDER_MAX`, os DTOs correspondentes ou o mapeamento de erros de validação no `AppExceptionFilter`.
