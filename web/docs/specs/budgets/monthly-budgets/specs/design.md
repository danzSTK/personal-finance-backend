---
area: budgets
type: spec
status: current
last_reviewed: 2026-12-08
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../architecture/api-error-handling.md
---

# Design — Orçamentos Mensais, Pacing e Painel Safe-to-Spend

## 1. Arquitetura & Fronteiras entre Módulos

```mermaid
flowchart TD
  App["src/app (routes + BudgetsRoutePage)"] --> Budgets["src/features/budgets (public index.ts)"]
  App --> Auth["src/features/auth (AuthAppShell + DashboardPage)"]
  Auth --> Budgets
  Budgets --> Categories["src/features/categories (public index.ts)"]
  Budgets --> Shared["src/shared (UI, errors, dateOnly, formatters)"]
  Transactions["src/features/transactions"] -. "invalida ['budgets'] por prefixo literal" .-> Budgets
  Accounts["src/features/accounts"] -. "invalida ['budgets'] por prefixo literal" .-> Budgets
  Categories -. "invalida ['budgets'] por prefixo literal" .-> Budgets
  FiscalNotes["src/features/fiscal-notes"] -. "invalida ['budgets'] por prefixo literal" .-> Budgets
```

- **`src/features/budgets/`** é um módulo novo, 100% acíclico:
  - Importa de `@/features/categories` (apenas barrel público: `useCategories`, `CategoryCombobox`, `CategoryVisualBadge`, `Category`, `CategoryTreeItem`, `filterActiveCategoryTree`, `buildCategoryLookup`, `getCategoryColorOption`, `getCategoryIconOption`).
  - Importa de `@/shared/*` (UI primitivos, `CurrencyInput`, `MonthYearPicker`, `ApiErrorAlert`, `dateOnly`, `formatters`, `errors`).
  - **Não** importa `transactions`, `accounts`, `fiscal-notes` nem `AuthAppShell` diretamente (usa `api` de `@/features/auth/api/auth.api` conforme padrão `DT-01`).
  - **API Pública (`src/features/budgets/index.ts`):**
    - `BudgetsPage`
    - `DashboardBudgetsWidget`
    - `useBudgetsOverview`
    - `BUDGET_QUERY_KEYS`
    - Tipos públicos (`BudgetOverviewResponse`, `BudgetOverviewItem`, `BudgetPacingStatus`, `BudgetPeriodType`, `BudgetSummary`, etc.)
- **Compositor fino de rota (`src/app/pages/BudgetsRoutePage.tsx`):** envolve `<BudgetsPage />` com `<AuthAppShell activeSection="budgets" title="Orçamentos" subtitle="..." />`.
- **Invalidação cross-module sem ciclos:**
  - `transactions`, `accounts`, `categories` e `fiscal-notes` adicionam `budgets: ['budgets'] as const` em seus `*_EXTERNAL_QUERY_KEY_PREFIXES` e invalidam `{ queryKey: ['budgets'], exact: false }` nas mutações relevantes.
- **Vite proxy (`vite.config.ts`):** adicionar `'/budgets': { target: 'http://localhost:3000', bypass: htmlBypass }`.

## 2. Contratos HTTP & TanStack Query

Baseados na PR `#161` (`../docs/integrations/budgets/`):

- **Endpoints (`BUDGET_API_ENDPOINTS`):**
  - `GET /budgets` e `GET /budgets?yearMonth=YYYY-MM` → `BudgetOverviewResponse` (`object: 'budget.overview'`)
  - `POST /budgets` (`CreateBudgetDto`: `{ categoryId, yearMonth, limitCents }`) → `BudgetItemResponse` (`201`)
  - `PATCH /budgets/:id` (`UpdateBudgetDto`: `{ limitCents }`) → `BudgetItemResponse` (`200`)
  - `DELETE /budgets/:id` → `204`
  - `POST /budgets/copy` (`CopyBudgetsDto`: `{ sourceYearMonth, targetYearMonth }`) → `BudgetCopyResultResponse` (`200`)
- **Query Keys (`BUDGET_QUERY_KEYS`):**
  - `budgets: ['budgets'] as const`
  - `overview: (yearMonth?: string) => ['budgets', 'overview', yearMonth ?? 'current'] as const`
- **Revalidação:** todas as mutações (`useCreateBudget`, `useUpdateBudget`, `useDeleteBudget`, `useCopyBudgets`) invalidam `{ queryKey: BUDGET_QUERY_KEYS.budgets, exact: false }`.

## 3. Catálogo de Erros (`src/shared/errors/`)

### 3.1 Novos códigos em `API_ERROR_CODES`
- `invalidBudget: 'INVALID_BUDGET'`
- `budgetCopySameMonth: 'BUDGET_COPY_SAME_MONTH'`
- `budgetNotFound: 'BUDGET_NOT_FOUND'`
- `budgetCategoryNotFound: 'BUDGET_CATEGORY_NOT_FOUND'`
- `budgetAlreadyExists: 'BUDGET_ALREADY_EXISTS'`
- `budgetCategoryIneligible: 'BUDGET_CATEGORY_INELIGIBLE'`
- `budgetCategoryArchived: 'BUDGET_CATEGORY_ARCHIVED'`
- `budgetParentLimitExceeded: 'BUDGET_PARENT_LIMIT_EXCEEDED'`
- `budgetLimitBelowSubcategoriesSum: 'BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM'`
- `categoryHasBudgets: 'CATEGORY_HAS_BUDGETS'`
- `categoryMergeBudgetConflict: 'CATEGORY_MERGE_BUDGET_CONFLICT'`
- `categoryMergeBudgetLimitExceeded: 'CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED'`
- `categoryMoveBudgetLimitExceeded: 'CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED'`

### 3.2 Formatação rica com `details` em `resolveApiError.ts`
- `BUDGET_PARENT_LIMIT_EXCEEDED`: usa `details.availableForChildrenCents` e `details.parentLimitCents` para exibir ex.: *"Disponível no limite da categoria principal: R$ 150,00 (teto de R$ 500,00)."*
- `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM`: usa `details.childrenSumCents` e `details.deficitCents` para exibir ex.: *"As subcategorias já somam R$ 450,00 neste mês. Informe pelo menos esse valor ou reduza as subcategorias primeiro."*
- `CATEGORY_HAS_BUDGETS`: usa `details.budgetsCount` para explicar que há orçamentos vinculados e que a categoria pode ser mesclada ou ter seus orçamentos removidos antes da exclusão simples.
- `CATEGORY_MERGE_BUDGET_CONFLICT`: usa `details.conflictingYearMonths` (formatando meses como `12/2026`) para listar os meses em conflito onde origem e destino já possuem orçamento.
- `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED` / `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`: lista os meses em `details.conflicts[].yearMonth` onde o teto do Pai seria ultrapassado.

### 3.3 Contextos de erro
Adicionar em `ApiErrorContext`: `'budgets.overview' | 'budgets.create' | 'budgets.update' | 'budgets.delete' | 'budgets.copy'`.

## 4. Estrutura Atomic Design (`src/features/budgets/`)

```text
src/features/budgets/
├── AGENTS.md
├── index.ts
├── api/
│   ├── queries.ts
│   └── mutations.ts
├── constants/
│   └── budget.constants.ts
├── schemas/
│   └── budget.schema.ts
├── types/
│   ├── budget.types.ts
│   └── budget-ui.types.ts
├── utils/
│   ├── budget.utils.ts
│   └── budget.utils.test.ts
└── components/
    ├── atoms/
    │   └── BudgetPacingBadge.tsx
    ├── molecules/
    │   ├── BudgetProgressBar.tsx
    │   ├── BudgetProgressBar.test.tsx
    │   ├── BudgetSummaryHero.tsx
    │   └── BudgetSummaryHero.test.tsx
    ├── organisms/
    │   ├── BudgetItemCard.tsx
    │   ├── BudgetFormSheet.tsx
    │   ├── BudgetFormSheet.test.tsx
    │   ├── BudgetDeleteDialog.tsx
    │   ├── CopyBudgetsDialog.tsx
    │   ├── CopyBudgetsDialog.test.tsx
    │   └── DashboardBudgetsWidget.tsx
    └── pages/
        ├── BudgetsPage.tsx
        └── BudgetsPage.test.tsx
```

> **Nota de Atomic Design:** `DashboardBudgetsWidget.tsx` vive em `components/organisms/` (e não em `molecules/`) porque realiza data fetching próprio via `useBudgetsOverview` (TanStack Query), gerencia estados de loading/error/empty e compõe outros molecules e atoms (`BudgetProgressBar`, `BudgetPacingBadge`, `CategoryVisualBadge`).

## 5. Decisões Visuais & Tokens (Danfy Dark + Material 3)

- **Superfícies:** `bg-card`, `border-border`, `bg-secondary/40`, `bg-background`. Zero cores hardcoded ou paletas Tailwind brutas (`slate-*`, `emerald-*`, `red-*`, etc.).
- **Semântica financeira:**
  - `safeToSpendCents >= 0`: `text-state-income`; `< 0`: `text-state-expense` com badge *"Déficit"*.
  - `netVarianceCents >= 0` (`PAST`): `text-state-income`; `< 0`: `text-state-expense`.
  - `plannedBalanceCents >= 0` (`FUTURE`): `text-state-income`; `< 0`: `text-state-expense`.
  - `reserveBalanceCents`: tom neutro/informativo (`text-muted-foreground` / `text-foreground`) separado por borda (`border-t border-border`) e rótulo explícito *"Fora do saldo livre"*.
- **Estados de Pacing (`BudgetPacingBadge` & `BudgetProgressBar`):**
  - `EXCEEDED`: `bg-state-expense/15 text-state-expense border-state-expense/30` + barra `bg-state-expense` + trecho pendente `bg-state-expense/45`.
  - `LIMIT_REACHED`: `bg-state-info/15 text-state-info border-state-info/30` + barra `bg-state-info` + trecho pendente `bg-state-info/45`.
  - `WARNING`: `bg-state-warning/15 text-state-warning border-state-warning/30` + barra `bg-state-warning` + trecho pendente `bg-state-warning/45`.
  - `ON_TRACK`: `bg-state-income/15 text-state-income border-state-income/30` + barra `bg-state-income` + trecho pendente `bg-state-income/45`.
- **Marcador do dia (`timeElapsedRatio`):** linha vertical de `2px` (`bg-foreground/70`) posicionada em `left: ${clamp(timeElapsedRatio * 100, 0, 100)}%` sobre a barra em `CURRENT`, com título/legenda *"Dia X de Y (Z% do mês)"*.
- **Herança visual nos cards:** `resolveBudgetCategoryVisual(item.category)` resolve `colorToken` e `iconKey` usando `category.colorToken ?? category.parent?.colorToken` e `category.iconKey ?? category.parent?.iconKey`, renderizando `CategoryVisualBadge` de `@/features/categories`.

## 6. Ownership de Estado

- **URL (`?month=YYYY-MM`):** competência ativa em `/budgets`.
- **TanStack Query:** `useBudgetsOverview(yearMonth)` em `/budgets` e `DashboardBudgetsWidget`; `useCategories({ type: 'EXPENSE', includeArchived: false, limit: 100 }, { enabled: isOpen })` lazy dentro de `BudgetFormSheet`.
- **Estado local em `BudgetsPage`:**
  - `sortBy: BudgetSortOption` (default `'pacing'`)
  - `statusFilter: BudgetStatusFilter` (default `'ALL'`)
  - `expandedIds: Set<string>` (Pais com subcategorias — expandidos por padrão quando houver subcategoria em `EXCEEDED` ou `WARNING`, recolhíveis pelo usuário)
  - `isPastEditingUnlocked: boolean` (default `false`, reseta ao mudar de `yearMonth`)
  - `sheetState: BudgetSheetState`, `deleteState: BudgetDeleteState`, `isCopyDialogOpen: boolean`
- **React Hook Form + Zod:** `BudgetFormSheet` (`budgetFormSchema`) e `CopyBudgetsDialog`.

## 7. Estratégia de Testes

- Unitários puros: `budget.utils.test.ts` (sorting Pacing/categoria/consumo, filtros, teto hierárquico, deep-links, parsing/shift de `yearMonth`), `resolveApiError.test.ts` (todos os 13 novos códigos + formatação de `details`).
- Componentes e páginas: `BudgetProgressBar.test.tsx`, `BudgetSummaryHero.test.tsx` (`CURRENT`, `PAST`, `FUTURE`), `BudgetFormSheet.test.tsx` (dica de teto pai/filha, `409` conflitos), `CopyBudgetsDialog.test.tsx` (relatório de copiados + pulados), `BudgetsPage.test.tsx` (ordenação padrão Pacing + troca no seletor, proteção de mês passado, filtros de status), `CategoryDeleteDialogs.test.tsx` (`CATEGORY_HAS_BUDGETS`, `CATEGORY_MERGE_BUDGET_CONFLICT`, `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`), `CategoryFormSheet.test.tsx` (`CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`), e teste de navegação/Dashboard.
