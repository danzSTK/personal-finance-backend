# Módulo Budgets — Instruções Locais

Este módulo gerencia orçamentos mensais de despesa (`EXPENSE`) por categoria raiz ou subcategoria, calcula consumo realizado (`EFFECTIVE`) e agendado (`PENDING`), classifica o ritmo de gasto (**Pacing**) e expõe o **Saldo Livre (`Safe-to-Spend`)** da competência atual, além de visões de fechamento (`PAST`) e planejamento (`FUTURE`).

## Documentação Obrigatória

Antes de planejar ou alterar código neste módulo, leia:

- `docs/budgets/README.md` — Índice, estado de implementação e escopo fora da V1.
- `docs/budgets/decisions/monthly-budgets.md` — Decisões `DEC-001` a `DEC-012`, fórmulas completas, envelopes de topo ($E_{\text{top}}$) e tabela do `Safe-to-Spend`. **Qualquer mudança em cálculo exige ler este arquivo inteiro.**
- `docs/specs/budgets/monthly-budgets/specs/` — `requirements.md`, `design.md`, `tasks.md` e `decisions.md` da entrega (Issue `#159`).
- `docs/architecture/module-boundaries.md` §6 — Fronteira acíclica `BudgetsCoreModule` / `CategoriesCoreModule` / `BudgetsModule`.
- `docs/categories/decisions/subcategories.md` (seção de integração com `budgets`) — Arquivamento, delete simples, merge (Casos A/B/C) e mudança de `parentId`.
- `docs/database/schema.md` (seção `budgets` e `users.timezone`) — Constraints, índices e triggers `trg_budgets_validate_integrity` / `trg_categories_validate_budget_integrity`.
- `docs/integrations/budgets/` — Contrato HTTP consumido pelo frontend.
- `docs/platform/dates-and-times/` — `yearMonth`/`DateOnly` vs `Instant` e virada de dia pelo fuso do usuário.
- `docs/tests/e2e/budgets.md` e `docs/tests/integration/budgets-postgres.md` — Suítes `budgets.e2e-spec.ts` e `budgets-postgres.integration-spec.ts`.

## Superfície do Módulo (Endpoints, Use Cases e Repositórios)

- **Endpoints HTTP (`/api/v1`):**
  - `GET /budgets?yearMonth=YYYY-MM` (`GetBudgetsOverviewUseCase`) — painel unificado `budget.overview` com `calendar`, `summary` discriminado (`budget.summary.current` | `budget.summary.past` | `budget.summary.future`) e `items[]` hierárquicos (`budget.item`).
  - `POST /budgets` (`CreateBudgetUseCase`), `PATCH /budgets/:id` (`UpdateBudgetUseCase`), `DELETE /budgets/:id` (`DeleteBudgetUseCase`, `204`).
  - `POST /budgets/copy` (`CopyBudgetsUseCase`, `200`) — cópia idempotente com relatório `budget.copy_result`.
- **Módulos Nest:**
  - `BudgetsCoreModule` — `BudgetOrmEntity`, `IBudgetRepository` (`BudgetRepository`) e exporta `BudgetCategoryLifecyclePort` (`BudgetCategoryLifecycleAdapter`). **Não importa** `CategoriesCoreModule`, `AccountsCoreModule` nem `TransactionsModule`.
  - `BudgetsModule` — importa `BudgetsCoreModule` + `CategoriesCoreModule`, expõe `BudgetsController`, os use cases e o read-model CQRS `IBudgetOverviewQueryRepository` (`BudgetOverviewQueryRepository`).
- **Portas cross-module:**
  - Consumida: `CategoryBudgetLockQueryPort` (de `categories`) — única forma de ler/travar categorias e seus pais.
  - Exposta: `BudgetCategoryLifecyclePort` — usada por `DeleteCategoryUseCase`, `DeleteCategoryWithMergeUseCase` e `UpdateCategoryUseCase` dentro do mesmo `EntityManager`.
- **Erros:** códigos centralizados em `application/errors/budget-error-codes.constants.ts` (`BudgetErrorCodes`); motivos de cópia ignorada em `domain/enums/budget-copy-skip-reason.enum.ts`. Use a skill `platform-errors` para criar ou alterar qualquer erro.

## Regras de Fronteira

- **Grafo acíclico, zero `forwardRef()`:** `BudgetsCoreModule` → `CategoriesCoreModule` ← `BudgetsModule`. Nunca faça `BudgetsCoreModule` importar outro módulo de domínio.
- **Sem acesso direto a categorias:** a camada de aplicação de `budgets` não importa `ICategoryRepository`, `Category` nem ORM de `categories`; use exclusivamente `CategoryBudgetLockQueryPort`. Os únicos imports de ORM externo tolerados são as relações `@ManyToOne` em `BudgetOrmEntity` (`CategoryOrmEntity`, `UserOrmEntity`), conforme `module-boundaries.md`.
- **Dono único da mutação:** só os use cases deste módulo e o `BudgetCategoryLifecycleAdapter` escrevem em `budgets`. Quando `categories` precisar mover/validar orçamentos, estenda a `BudgetCategoryLifecyclePort` — nunca escreva em `budgets` a partir de `categories`.
- **Read-model CQRS:** `BudgetOverviewQueryRepository` lê `budgets`, `categories`, `accounts` e `transactions` via `DataSource` (mesmo padrão de `AccountBalanceRepository`), **somente leitura**. Nenhuma escrita em tabelas de outros módulos.

## Regras de Domínio e Invariantes

- **Escopo V1 (`DEC-001`):** apenas categorias `EXPENSE`, gerenciáveis (`isSystem = false`) e ativas para criar/editar. Persistência explícita por `year_month`, **sem rollover** entre meses. `UNIQUE (user_id, category_id, year_month)`.
- **`yearMonth` (`DEC-012`):** formato `^[1-9][0-9]{3}-(0[1-9]|1[0-2])$` em DTO, domínio e `CHK_budgets_year_month` (ano `0000` é inválido no PostgreSQL). Use `BUDGET_YEAR_MONTH_REGEX` (`@/common/models/constants/budget.constants.ts`), nunca regex inline.
- **Hierarquia:** $\sum \text{childrenLimits} \le \text{parentLimit}$ em todo mês, validada na aplicação (`BUDGET_PARENT_LIMIT_EXCEEDED`, `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM`) **e** nas triggers do banco.
- **Categorias arquivadas (`DEC-008`):** `POST`/`PATCH` falham com `409 BUDGET_CATEGORY_ARCHIVED`; `DELETE` continua permitido; `copy` pula com `ARCHIVED_CATEGORY`. Meses passados permanecem editáveis no backend (a trava é da UX).
- **Cópia (`DEC-009`):** processa Categorias Raiz antes de Subcategorias (`categoryId ASC` em cada grupo), nunca sobrescreve orçamento existente no destino e pula apenas o item conflitante (`ALREADY_EXISTS`, `ARCHIVED_CATEGORY`, `PARENT_LIMIT_EXCEEDED`, `LIMIT_BELOW_SUBCATEGORIES_SUM`), retornando `200`.
- **Concorrência (`DEC-010`):** toda mutação abre `dataSource.transaction`, adquire `FOR UPDATE` na família de categorias (incluindo a Pai) **em ordem crescente de UUID** via `CategoryBudgetLockQueryPort` **antes** de ler ou gravar `budgets`, e propaga `{ manager }` a todos os repositórios. Nunca valide a hierarquia fora da transação. As triggers são defesa em profundidade, não substituto.
- **FK (`DEC-003`):** `FK_budgets_category` é `ON DELETE NO ACTION` (não `RESTRICT`) para não quebrar `DELETE FROM users` em cascata. Não altere sem `database-review` + `migration-rollout`.
- **Sem cache Redis na V1 (`DEC-005`):** não adicione `Cached*Repository` para `budgets` nem para o overview sem nova decisão documentada — o painel depende de escritas em `accounts`, `transactions`, `categories` e `budgets`.

## Precisão Monetária e Pacing

- **Centavos inteiros sempre:** `limitCents` e todos os agregados são `bigint` no PostgreSQL e `number` validado com `Number.isSafeInteger()` no TypeScript. Converta valores vindos do banco com o `toSafeCents` compartilhado (`@/common/utils/safe-cents.util`; estouro de faixa lança `AggregateAmountOutOfRangeError` → `422 AGGREGATE_AMOUNT_OUT_OF_RANGE`, dado inválido continua `Error`) e some/subtraia com `safeAddCents` / `safeSubtractCents` / `safeSumCents` (`domain/services/safe-cents-arithmetic.ts`). Nunca use `float`, `parseFloat` ou soma direta sem verificação de overflow.
- **Pacing em `BigInt` (`DEC-006`):** a classificação `EXCEEDED` → `LIMIT_REACHED` → `WARNING` → `ON_TRACK` usa **multiplicação cruzada inteira** em `BudgetPacingCalculator`. `timeElapsedRatio` e `consumedRatio` arredondados (4 casas) são **apenas para serialização** e nunca participam da classificação.
- **Arredondamentos fixos:** `dailyAllowanceCents = Math.floor(remainingCents / remainingDays)` (piso conservador; `null` em `PAST`/`FUTURE`) e `averageTicketCents = Math.round(consumedTotalCents / transactionCount)`.
- **Consumo:** `EXPENSE` com `status IN ('EFFECTIVE','PENDING')`, `deleted_at IS NULL`, em **todas** as contas do usuário (inclusive `CREDIT_CARD`, arquivadas e `include_in_total = false`). Categoria Raiz agrega as próprias transações + as de **todas** as subcategorias; subcategoria agrega só as próprias.
- **Envelopes de topo ($E_{\text{top}}$):** totais monetários de `summary` somam **somente** orçamentos de Raiz + Subcategorias cuja Pai não tem orçamento no mês (zero dupla contagem). Contadores `budgetsCount` / `exceededBudgetsCount` contam todos os orçamentos exibidos.
- **`Safe-to-Spend` (`DEC-011`):** contas operacionais = `BANK`/`CASH`, não arquivadas, `include_in_total = true`. `CREDIT_CARD` consome orçamento mas não entra em `operationalBalanceCents` nem em `pendingExpensesCents`. Só `EXPENSE`/`INCOME` `PENDING` entram nos pendentes (nunca `TRANSFER`/`ADJUSTMENT`). `safeToSpendCents` pode ser negativo — **nunca faça clamp para `0`**. `pendingIncomeCents` só afeta `projectedSafeToSpendCents`.
- **Identidades que testes devem preservar:** `committedTotalCents === pendingExpensesCents + unspentBudgetsCents`, `safeToSpendCents === operationalBalanceCents - committedTotalCents`, `remainingCents - exceededCents === limitCents - consumedTotalCents`.

## Regras Temporais

- `yearMonth`, `monthStart`, `monthEnd` e `referenceDate` são `DateOnly` (strings). Não converta para `Date` nem use `toISOString().slice(...)`.
- "Hoje" e a competência atual vêm de `BudgetCalendarCalculator` usando `users.timezone` (allowlist `SUPPORTED_USER_TIMEZONES`, fallback `'America/Sao_Paulo'` via `resolveSupportedUserTimezone`). Nunca determine dia/mês em UTC.

## Testes

- Calculadoras de domínio (`BudgetCalendarCalculator`, `BudgetPacingCalculator`, `safe-cents-arithmetic`) são testes puros, sem `TestingModule`, e devem cobrir fronteiras exatas (ex.: 30% no dia 3 de 30 → `WARNING`, `c === L` → `LIMIT_REACHED`, último dia do mês com `remainingDays = 1`, anos bissextos).
- Locks, triggers, constraints e concorrência só são provados em `budgets-postgres.integration-spec.ts` (Testcontainers). Siga `test-suite-governance` ao alterar as suítes.
