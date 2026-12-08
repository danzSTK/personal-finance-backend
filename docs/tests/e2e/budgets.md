# `budgets.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/budgets.e2e-spec.ts`
- Categoria: E2E
- Objetivo: validar o contrato HTTP completo de `budgets` (`GET /budgets`, `POST /budgets`, `PATCH /budgets/:id`, `DELETE /budgets/:id`, `POST /budgets/copy`) e a exposição somente leitura do campo `timezone` em `GET /users/me`, incluindo validação de DTOs (`ValidationPipe`), discriminadores `object` e tradução de `PlatformErrors` pelo `AppExceptionFilter`.
- Fora de escopo: validação criptográfica de JWT/cookies, persistência real em PostgreSQL 16 (triggers, constraints e locks `FOR UPDATE`), queries SQL analíticas reais de `BudgetOverviewQueryRepository` e execução real dos casos de uso (cobertos pela suíte de integração `budgets-postgres.integration-spec.ts`).

## Comportamentos comprovados

- rejeita requisições sem sessão autenticada em `GET /budgets`, `POST /budgets`, `PATCH /budgets/:id`, `DELETE /budgets/:id` e `POST /budgets/copy` com `401 UNAUTHORIZED` antes de acionar os use cases;
- `GET /budgets`:
  - retorna `200` com `object: "budget.overview"`, `periodType` (`CURRENT`, `PAST` ou `FUTURE`), `calendar`, `summary` discriminado (`budget.summary.current`, `budget.summary.past` ou `budget.summary.future`) e `items[]` hierárquicos;
  - encaminha `user.id`, `user.timezone` e `yearMonth` opcional ao `GetBudgetsOverviewUseCase`;
  - rejeita `yearMonth` inválido (ex.: `"2026-13"`, `"0000-01"`, `"2026-1"`) e query parameters extras com `400 VALIDATION_ERROR`;
- `POST /budgets`:
  - cria orçamento com `categoryId`, `yearMonth` e `limitCents > 0`, retornando `201` e `object: "budget.item"`;
  - rejeita `categoryId` não-UUID, `yearMonth` inválido, `limitCents <= 0`, `limitCents` decimal ou campos extras com `400 VALIDATION_ERROR`;
  - mapeia via `AppExceptionFilter` os erros `InvalidBudgetError` (`400 INVALID_BUDGET`), `BudgetCategoryNotFoundError` (`404 BUDGET_CATEGORY_NOT_FOUND`), `BudgetAlreadyExistsError` (`409 BUDGET_ALREADY_EXISTS`), `BudgetCategoryIneligibleError` (`409 BUDGET_CATEGORY_INELIGIBLE`), `BudgetCategoryArchivedError` (`409 BUDGET_CATEGORY_ARCHIVED`), `BudgetParentLimitExceededError` (`409 BUDGET_PARENT_LIMIT_EXCEEDED` com `details`) e `BudgetLimitBelowSubcategoriesSumError` (`409 BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM` com `details`);
- `PATCH /budgets/:id`:
  - atualiza `limitCents` retornando `200` com `object: "budget.item"`;
  - valida `:id` como UUID (`400`), `limitCents` (`400 VALIDATION_ERROR`) e mapeia `BudgetNotFoundError` (`404 BUDGET_NOT_FOUND`), `BudgetCategoryArchivedError` (`409`) e erros de invariante hierárquica (`409`);
- `DELETE /budgets/:id`:
  - retorna `204 No Content` e mapeia `BudgetNotFoundError` (`404 BUDGET_NOT_FOUND`) e `:id` não-UUID (`400`);
- `POST /budgets/copy`:
  - encaminha `sourceYearMonth` e `targetYearMonth`, retornando `200` com `object: "budget.copy_result"` (contadores, `copied[]` e `skipped[]`);
  - mapeia `BudgetCopySameMonthError` para `400 BUDGET_COPY_SAME_MONTH` e rejeita formatos inválidos com `400 VALIDATION_ERROR`;
- `GET /users/me`:
  - inclui o campo somente leitura `timezone` (ex.: `"America/Sao_Paulo"`) em `UserProfileResponseDto`.

## Composição

- Componentes reais: aplicação NestJS, `BudgetsController`, `UsersController`, DTOs de entrada e resposta de `budgets` e `UserProfileResponseDto`, `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`, `createValidationException`), `AppExceptionFilter`, roteamento HTTP e Supertest.
- Componentes mockados: casos de uso injetados em `BudgetsController` (`GetBudgetsOverviewUseCase`, `CreateBudgetUseCase`, `UpdateBudgetUseCase`, `DeleteBudgetUseCase`, `CopyBudgetsUseCase`), dependências de `UsersController` e `TestSessionGuard` (guard sintético registrado como `APP_GUARD` que injeta um `User` sintético com `timezone`).

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| Nenhuma externa | — | processo Jest/Nest em memória | — |

- Docker: não.
- Rede externa: não.
- Credenciais reais: não.
- Portas: porta efêmera em memória gerenciada pelo Supertest.

## Isolamento e cleanup

Usa entidades e outputs sintéticos recriados com mocks limpos em `beforeEach` (`jest.clearAllMocks()`). Não depende de ordem de execução nem de variáveis de ambiente locais, e encerra a aplicação NestJS em `afterAll` (`app.close()`).

## Execução

```bash
# Diagnóstico direcionado
npm run test:e2e -- budgets.e2e-spec.ts

# Validação agregada obrigatória
npm run test:e2e
```

- Job de CI: `Unit and E2E tests`.
- Falhas de ambiente conhecidas: nenhuma específica além de build/dependências Node padrão.

## Quando atualizar

Atualizar esta página quando mudarem rotas de `budgets` ou `GET /users/me`, DTOs de entrada/consulta/resposta, discriminadores `budget.*`, mapeamentos de `PlatformErrors` no `AppExceptionFilter`, comportamentos de validação (`ValidationPipe`) ou mocks do módulo de teste.
