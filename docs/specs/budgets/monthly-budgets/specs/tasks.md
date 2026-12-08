---
area: budgets
type: spec-tasks
status: current
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks — Orçamentos Mensais, Pacing e Saldo Livre (`Safe-to-Spend`)

Lista ordenada de tarefas executáveis em ondas incrementais. Implementação só inicia após aprovação explícita desta Spec pelo usuário.

## Wave 1 — Fundação de Banco, `users.timezone` e Contratos Compartilhados

- [ ] 1. Criar catálogo backend-owned de timezones (`api/src/common/models/constants/user-timezone.constants.ts`), constantes de orçamento (`budget.constants.ts`) e discriminadores em `response-object.constants.ts` (exportando em `constants/index.ts`).
- [ ] 2. Evoluir `users` para suportar `timezone`: atualizar `User`, `UserOrmEntity`, `UserMapper`, `CachedUserRepository` (com fallback retrocompatível `DEFAULT_USER_TIMEZONE`), `UserProfileResponseDto`, `UsersController.getMe` Swagger schema e testes unitários correspondentes.
- [ ] 3. Criar `BudgetOrmEntity`, registrar em `api/src/config/entities.ts`, criar migration de Expand `1789300000000-AddUserTimezoneAndBudgets.ts` (`users.timezone` + `budgets` + constraints + índices + `trg_budgets_updated_at` + `trg_budgets_validate_integrity` + `trg_categories_validate_budget_integrity` + `down()` seguro) e atualizar `docs/database/schema.md`.

## Wave 2 — Domínio de `budgets`, Motor Matemático e `BudgetsCoreModule`

- [ ] 4. Criar enums de domínio (`BudgetPacingStatus`, `BudgetPeriodType`, `BudgetCopySkipReason`), `InvalidBudgetError`, entidade `Budget` e interfaces `IBudgetRepository` / `IBudgetOverviewQueryRepository`.
- [ ] 5. Implementar `BudgetCalendarCalculator` e `BudgetPacingCalculator` (aritmética exata com `BigInt`, piso em `dailyAllowanceCents`, arredondamento em `averageTicketCents`, 4 casas em ratios) com testes unitários exaustivos cobrindo virada de mês em `America/Sao_Paulo`, anos bissextos, `0.1 + 0.2`, conta fixa 100% no dia 1 e fronteiras numéricas.
- [ ] 6. Implementar `BudgetMapper`, `BudgetRepository`, `BudgetCategoryLifecyclePort`, `BudgetCategoryLifecycleAdapter` e `BudgetsCoreModule` (sem importar `CategoriesCoreModule`).

## Wave 3 — Integração de Lifecycle em `categories` e Catálogo de Erros

- [ ] 7. Criar `BudgetErrorCodes` + classes de `ApplicationError` em `api/src/modules/budgets/application/errors/`, adicionar os 4 novos códigos em `CategoryErrorCodes` + classes de erro em `categories/application/errors/` e registrar todos no `AppExceptionFilter` (com testes em `app-exception.filter.spec.ts`).
- [ ] 8. Integrar `BudgetsCoreModule` e `BudgetCategoryLifecyclePort` em `CategoriesCoreModule`, atualizando `DeleteCategoryUseCase`, `DeleteCategoryWithMergeUseCase` (lock determinístico `[source, target, targetParent?]` + Casos A, B e C) e `UpdateCategoryUseCase` (mudança de `parentId`), com testes unitários completos.

## Wave 4 — Use Cases, Query Analítica e Camada HTTP de `budgets`

- [ ] 9. Implementar `BudgetOverviewQueryRepository` (SQL agregado para orçamentos + projeção mínima de categoria/pai, consumo mensal da subárvore em todas as contas, saldos `EFFECTIVE` operacional/reserva e pendências `CURRENT` e `FUTURE`).
- [ ] 10. Implementar casos de uso `CreateBudgetUseCase`, `UpdateBudgetUseCase`, `DeleteBudgetUseCase`, `CopyBudgetsUseCase` (pais antes de filhas, locks `FOR UPDATE` ordenados, skip com relatório detalhado) e `GetBudgetsOverviewUseCase` (montagem de árvore, envelopes de topo sem dupla contagem, `CURRENT`/`PAST`/`FUTURE`), com testes unitários cobrindo todos os cenários e a tabela de 6 passos do `Safe-to-Spend`.
- [ ] 11. Criar DTOs de entrada/saída com `@ApiProperty` detalhados em PT-BR, implementar `BudgetsController` (`GET /budgets`, `POST /budgets`, `PATCH /budgets/:id`, `DELETE /budgets/:id`, `POST /budgets/copy`), `BudgetsModule` e registrar em `ApiModule`.

## Wave 5 — Testes E2E, Integração Real PostgreSQL 16 e Documentação Viva

- [ ] 12. Criar suíte E2E HTTP (`api/test/budgets.e2e-spec.ts`) validando contratos, DTOs, status codes, `PlatformErrors` e `GET /users/me` (`timezone`).
- [ ] 13. Criar suíte de integração real PostgreSQL 16 (`api/test/budgets-postgres.integration-spec.ts`) cobrindo Bloco A (DDL/constraints/triggers/cascade por `users`), Bloco B (6 passos `Safe-to-Spend`, `PAST`, `FUTURE`, `copy`, lifecycle `categories`) e Bloco C (concorrência real `Promise.all` contra write-skew e deadlocks).
- [ ] 14. Consolidar documentação viva completa: `docs/budgets/README.md`, `docs/budgets/decisions/monthly-budgets.md`, `docs/categories/decisions/subcategories.md`, `docs/integrations/budgets/*`, `docs/integrations/users/get-me.md`, `docs/architecture/module-boundaries.md`, `docs/tests/integration/budgets-postgres.md`, `docs/tests/README.md` e revisão final dos checks (`format:check`, `lint:check`, `typecheck`, `build`, suítes unitária, E2E e integração).
