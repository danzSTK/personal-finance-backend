---
area: budgets
type: index
status: current
last_reviewed: 2026-12-09
related:
  - ../README.md
  - ../architecture/module-boundaries.md
  - ../architecture/api-error-handling.md
  - ./concepts/budget-model-and-safe-to-spend.md
  - ./flows/manage-and-copy-budgets.md
  - ./decisions/pacing-sort-and-dashboard-widget.md
  - ./components/budget-components.md
  - ./reference/api-and-contracts.md
  - ../specs/budgets/monthly-budgets/specs/requirements.md
---

# Módulo `budgets`

O módulo `budgets` governa os **Orçamentos Mensais**, o acompanhamento de **Pacing** (ritmo de consumo) e o painel **Safe-to-Spend (Saldo Livre)** em `/budgets`, além do resumo compacto `DashboardBudgetsWidget` integrado à Dashboard (`/dashboard`). Ele permite definir limites mensais para categorias e subcategorias de despesa (`EXPENSE`), acompanhar consumo efetivado e pendente com marcador temporal do mês, proteger meses encerrados contra edição acidental e copiar planos de orçamento de forma idempotente entre competências.

Todo o código proprietário reside em `src/features/budgets/`, com API pública consolidada em `src/features/budgets/index.ts`, compositor fino de rota em `src/app/pages/BudgetsRoutePage.tsx` e instruções locais em `src/features/budgets/AGENTS.md`.

## Mapa da Documentação

### Conceitos (`concepts/`)
- [Modelo de Orçamento, Pacing, Hierarquia e Safe-to-Spend](./concepts/budget-model-and-safe-to-spend.md) — Estados temporais (`PAST`, `CURRENT`, `FUTURE`), fórmula do `Safe-to-Spend`, barra em 2 camadas (efetivado + pendente), regras de Pacing e ordenação por urgência, hierarquia Pai → Subcategorias, filhas avulsas, herança visual e leitura de categorias arquivadas.

### Fluxos (`flows/`)
- [Gestão Mensal, Cópia Idempotente e Integração de Ciclo de Vida](./flows/manage-and-copy-budgets.md) — Navegação de competência via `?month=YYYY-MM` (timezone-safe), criação/edição com dica preventiva de teto, desbloqueio retroativo em `PAST`, exclusão sem afetar lançamentos, cópia mensal com relatório de pulados, deep links para `/transactions` e tratamento de erros de orçamento em `/categories`.

### Decisões (`decisions/`)
- [DEC-001 — Ordenação por Pacing, Widget na Dashboard, Bottom Bar Mobile e Isolamento Acíclico](./decisions/pacing-sort-and-dashboard-widget.md) — Escolha da ordenação padrão por urgência com seletor, integração na Dashboard, promoção de Orçamentos na barra mobile, trava suave em `PAST`, invalidação cross-module por prefixo literal e classificação de `DashboardBudgetsWidget` em `organisms/`.

### Componentes (`components/`)
- [Arquitetura de Componentes de Orçamentos](./components/budget-components.md) — Árvore Atomic Design (`BudgetPacingBadge`, `BudgetProgressBar`, `BudgetSummaryHero`, `DashboardBudgetsWidget`, `BudgetItemCard`, `BudgetFormSheet`, `BudgetDeleteDialog`, `CopyBudgetsDialog`, `BudgetsPage`), API pública `index.ts`, donos de estado e schema Zod.

### Referência (`reference/`)
- [API, Rotas, Query Keys, Invalidações e Erros de `budgets`](./reference/api-and-contracts.md) — Os 5 endpoints `/budgets`, objetos discriminados de resumo (`budget.summary.*`), query keys, invalidações cross-feature por prefixo literal (`['budgets']`) e catálogo dos 9 códigos `BUDGET_*` + 4 códigos `CATEGORY_*`.

## Fronteiras e Dependências

- **Código proprietário:** `src/features/budgets/`
- **API pública:** `src/features/budgets/index.ts` (exporta `BudgetsPage`, `DashboardBudgetsWidget`, `useBudgetsOverview`, `BUDGET_API_ENDPOINTS`, `BUDGET_QUERY_KEYS`, `isValidYearMonthString`, `yearMonthToString` e tipos públicos `Budget*`).
- **Compositor de rota:** `src/app/pages/BudgetsRoutePage.tsx` conecta `BudgetsPage` (`@/features/budgets`) ao `AuthAppShell` (`auth`), mantendo `budgets` sem dependência do layout de `auth`.
- **Consumidores cross-feature atuais (exclusivamente via `@/features/budgets`):**
  - `src/app/pages/BudgetsRoutePage.tsx` (`BudgetsPage`).
  - `src/features/auth/components/templates/DashboardPage.tsx` (`DashboardBudgetsWidget`).
- **Dependências de entrada:**
  - `@/features/categories` (exclusivamente via barrel público: `useCategories`, `CategoryCombobox`, `CategoryVisualBadge`, `filterActiveCategoryTree`, `normalizeCategoryTree`, `buildCategoryLookup`, `getCategoryColorOption`, `getCategoryIconOption` e tipos `Category`/`CategoryTreeItem`).
  - `src/shared/` (UI primitivos, `CurrencyInput`, `MonthYearPicker`, `ResponsiveActionMenu`, `ApiErrorAlert`, `useIsMobile`, `dateOnly`, `formatters`, `errors`).
  - `api` de `@/features/auth/api/auth.api` (dívida registrada `DT-01` em `../architecture/module-boundaries.md`).
- **Sem dependências cíclicas:** `budgets` não importa `transactions`, `accounts`, `fiscal-notes` nem `AuthAppShell`. Mutações de `transactions`, `accounts`, `categories` e `fiscal-notes` invalidam `['budgets']` (`exact: false`) por prefixo literal.

## Estado Atual de Implementação

### Implementado e Documentado
- [x] Rota privada `/budgets` (`BudgetsRoutePage` + `BudgetsPage`) com sincronização de competência em `?month=YYYY-MM` e resolução timezone-safe do mês corrente pelo backend (`users.timezone`).
- [x] Hero adaptativo `BudgetSummaryHero` discriminando `budget.summary.current` (Safe-to-Spend + projeção + reserva `INVESTMENT` separada), `budget.summary.past` (fechamento histórico) e `budget.summary.future` (planejamento).
- [x] Lista hierárquica (`BudgetItemCard`) sem cards aninhados, ordenação padrão por urgência de Pacing com seletor (`pacing`, `category`, `consumed`), filtros por status com contadores e barra em 2 camadas (`BudgetProgressBar`) com marcador do dia em `CURRENT`.
- [x] CRUD completo (`BudgetFormSheet` com dica preventiva de teto hierárquico e `BudgetDeleteDialog` sem afetar transações) e trava suave de edição retroativa em `PAST`.
- [x] Cópia mensal idempotente (`CopyBudgetsDialog` → `POST /budgets/copy`) com relatório detalhado de `copied[]` e `skipped[]`.
- [x] `DashboardBudgetsWidget` sincronizado com `selectedPeriod` na Dashboard e promoção de Orçamentos na barra inferior mobile (`Contas` movido para o menu `Mais`).
- [x] Catálogo de 9 códigos `BUDGET_*` + 4 códigos `CATEGORY_*` com formatação PT-BR rica em `src/shared/errors/`, fluxo de merge para `CATEGORY_HAS_BUDGETS` em `CategoryDeleteDialogs` e invalidação cross-module de `['budgets']`.

### Gaps Conhecidos / Pendente
- [ ] Edição de `users.timezone` nas preferências do usuário (campo somente leitura na V1 do backend; apenas tipado como `timezone?: string` em `User`).
- [ ] Rollover automático de sobras/estouros entre meses e série histórica multi-mês (fora de escopo da V1).
