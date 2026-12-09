# `budgets-postgres.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/budgets-postgres.integration-spec.ts`
- Categoria: integração
- Objetivo: validar em PostgreSQL 16 real a migration `1789300000000-AddUserTimezoneAndBudgets`, a compatibilidade N/N+1, as constraints e triggers de banco (`users.timezone`, tabela `budgets`, `trg_budgets_validate_integrity`, `trg_categories_validate_budget_integrity`, `FK_budgets_category` `ON DELETE NO ACTION`), os fluxos completos de `budgets` (`GetBudgetsOverviewUseCase` com os 6 passos do `Safe-to-Spend`, `PAST`, `FUTURE`, `CopyBudgetsUseCase`), o lifecycle integrado `categories` ↔ `budgets` e a serialização de concorrência real via `FOR UPDATE`.
- Fora de escopo: camada HTTP NestJS (`BudgetsController`, `ValidationPipe`, `AppExceptionFilter`, guards — cobertos em `budgets.e2e-spec.ts`), Redis, BullMQ/workers e provedores externos.

## Comportamentos comprovados

- **Bloco A — DDL, Migration `up -> down -> up`, Constraints, Triggers e Cascade por `users`:**
  - `AddUserTimezoneAndBudgets1789300000000` executa `up -> down -> up` de forma limpa quando `budgets` está vazio e bloqueia `down()` quando existem linhas em `budgets` (evitando perda silenciosa de dados);
  - `users.timezone` nasce com default `'America/Sao_Paulo'` e `CHK_users_timezone_format` é criada como `NOT VALID` (`convalidated = false` em `pg_constraint`), aceita tokens IANA válidos, rejeita imediatamente `INSERT` e `UPDATE` inválidos com `23514` e permite promoção para `convalidated = true` via `ALTER TABLE "users" VALIDATE CONSTRAINT "CHK_users_timezone_format"` em transação posterior;
  - `CHK_budgets_limit_cents` (`> 0`), `CHK_budgets_year_month` (incluindo rejeição de `'0000-01'` e `'2026-13'`) e `UQ_budgets_user_category_month` (`23505`) são aplicados no banco;
  - `FK_budgets_category` (`ON DELETE NO ACTION`): `DELETE FROM categories` com orçamento vinculado falha com PostgreSQL `23503`, enquanto `DELETE FROM users` apaga usuário, categorias e orçamentos em cascata no mesmo statement com sucesso;
  - triggers `trg_budgets_validate_integrity` e `trg_categories_validate_budget_integrity` rejeitam orçamento cross-user, categoria não-`EXPENSE`, `is_system = true`, `is_archived = true`, violação de `sum(childrenLimits) <= parentLimit` (na inserção/aumento de filha e na redução de pai), alteração de `user_id`/`type`/`is_system` de categoria com orçamento e mudança de `categories.parent_id` que exceda o teto do novo pai.
- **Bloco B — Fluxos Reais de Use Cases, SQL Analítico (`BudgetOverviewQueryRepository`) e Lifecycle `categories` ↔ `budgets`:**
  - cenário completo da tabela de **6 passos do `Safe-to-Spend`** (`CURRENT`) com transações reais em contas `BANK`, `CASH`, `INVESTMENT`, `CREDIT_CARD` e registros `soft-deleted` (`deleted_at IS NOT NULL`), comprovando invariância ao centavo, não dupla contagem de `PENDING`, separação de reserva e ressalva de `CREDIT_CARD`;
  - agregação na Categoria Pai somando subárvore completa (despesas diretas + subcategorias ativas, arquivadas e sem orçamento próprio);
  - competências `PAST` (fechamento histórico sem saldo operacional atual; `budgetsCount` e `exceededBudgetsCount` coerentes com filhas estouradas) e `FUTURE` (apenas `PENDING` dentro de `[monthStart, monthEnd]`, sem pendências atrasadas);
  - `CopyBudgetsUseCase` processando Categorias Raiz antes de Subcategorias, pulando categorias arquivadas (`ARCHIVED_CATEGORY`), já existentes (`ALREADY_EXISTS`) e conflitos hierárquicos (`PARENT_LIMIT_EXCEEDED` / `LIMIT_BELOW_SUBCATEGORIES_SUM`), além de idempotência;
  - lifecycle integrado real de `categories`: arquivar categoria com orçamento (`POST`/`PATCH` bloqueados com `409 BUDGET_CATEGORY_ARCHIVED`, `DELETE` permitido), bloqueio de `DeleteCategoryUseCase` (`409 CATEGORY_HAS_BUDGETS`), `DeleteCategoryWithMergeUseCase` (Casos A — incluindo irmãs sob o mesmo Pai —, B — incluindo filha mesclada na própria Pai — e C) e `UpdateCategoryUseCase` com mudança de `parentId` (`409 CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`).
- **Bloco C — Concorrência Real (`Promise.all` contra write-skew e deadlocks):**
  - execução simultânea (`Promise.allSettled`) de dois `CreateBudgetUseCase` para subcategorias irmãs cuja soma ultrapassa o teto da Categoria Pai serializa pelo lock `FOR UPDATE` na família de categorias: exatamente **1** operação vence e **1** falha com `409` (`BudgetParentLimitExceededError` / `BUDGET_PARENT_LIMIT_EXCEEDED`), sem *write-skew* e sem deadlock.

## Composição

- Componentes reais: PostgreSQL 16 (`postgres:16-alpine`), `DataSource` + migrations TypeORM, `BudgetRepository`, `BudgetOverviewQueryRepository`, `BudgetCategoryLifecycleAdapter`, `CategoryRepository`, `TransactionRepository`, `AccountRepository`, `UserRepository`, `CreateBudgetUseCase`, `UpdateBudgetUseCase`, `DeleteBudgetUseCase`, `CopyBudgetsUseCase`, `GetBudgetsOverviewUseCase`, `DeleteCategoryUseCase`, `DeleteCategoryWithMergeUseCase`, `UpdateCategoryUseCase` e `ArchiveCategoryUseCase`.
- Componentes mockados: nenhum para persistência PostgreSQL; eventuais dependências de cache Redis nos repositórios de `categories`/`accounts`/`users` usam repositório base PostgreSQL ou stubs no-op quando o teste foca apenas PostgreSQL 16.

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| Node.js | 24 | ambiente local / runner CI | sim |
| Docker | compatível com Testcontainers | daemon local ou CI | sim |
| PostgreSQL | `16-alpine` | Testcontainers, porta efêmera | sim |

- Docker: obrigatório (container descartável via `@testcontainers/postgresql`).
- Rede externa: apenas pull inicial da imagem `postgres:16-alpine` quando ausente no cache local.
- Credenciais reais: nenhuma (banco, usuário e e-mails sintéticos).
- Portas: efêmera, atribuída pelo Testcontainers.

## Isolamento e cleanup

Cada cenário cria registros com UUIDs e e-mails sintéticos após limpeza completa das tabelas (`TRUNCATE TABLE "budgets", "transactions", "categories", "accounts", "account_templates", "users" CASCADE`) em `beforeEach`. O teste `up -> down -> up` garante restauração da migration `up` em `try/finally`. Em `afterAll`, `dataSource.destroy()` e `postgresContainer.stop()` executam em `try/finally` tolerando falhas parciais.

## Execução

```bash
# Diagnóstico direcionado
npx jest --config ./test/jest-integration.json --runInBand test/budgets-postgres.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests` (sem alteração de pipeline ou nova imagem).
- Falhas de ambiente conhecidas: erro `Could not find a working container runtime strategy` antes dos testes indica Docker indisponível para o processo.

## Quando atualizar

Atualizar esta página quando mudarem a migration `1789300000000-AddUserTimezoneAndBudgets`, as triggers ou constraints de `budgets`/`users.timezone`, as regras de cálculo do `Safe-to-Spend`/`PAST`/`FUTURE`, as regras de lifecycle integrado com `categories`, os cenários de concorrência ou as dependências da suíte.
