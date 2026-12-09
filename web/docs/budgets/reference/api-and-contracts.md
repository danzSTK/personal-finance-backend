---
area: budgets
type: reference
status: current
last_reviewed: 2026-12-08
related:
  - ../README.md
  - ../concepts/budget-model-and-safe-to-spend.md
  - ../flows/manage-and-copy-budgets.md
  - ../../architecture/api-error-handling.md
  - ../../architecture/module-boundaries.md
  - ../../categories/reference/api-and-contracts.md
---

# Referência — API, Rotas, Query Keys, Invalidações e Erros de `budgets`

## Rotas Frontend, Parâmetros de URL e Proxy Dev

| Rota | Guard | Parâmetros de URL | Observação |
| --- | --- | --- | --- |
| `/budgets` (`AUTH_ROUTES.budgets`) | `PrivateRoute` | `month=YYYY-MM` (opcional; quando omitido ou inválido, o backend resolve o mês corrente via `users.timezone`) | Compositor `src/app/pages/BudgetsRoutePage.tsx`; título `Danfy \| Orçamentos`; proxy dev/preview `/budgets` com `htmlBypass` em `vite.config.ts` |

## Endpoints Consumidos e Query Keys

| Operação | Hook (`src/features/budgets/api/`) | Query Key (`BUDGET_QUERY_KEYS`) | Cache / Invalidação |
| --- | --- | --- | --- |
| `GET /budgets` / `GET /budgets?yearMonth=YYYY-MM` | `useBudgetsOverview(yearMonth?, { enabled? })` | `['budgets', 'overview', yearMonth ?? 'current']` | `staleTime: 30_000`, `retry: failureCount < 2` |
| `POST /budgets` | `useCreateBudget()` | — | Invalida `['budgets']` (`exact: false`); toast `Orçamento criado` |
| `PATCH /budgets/:id` | `useUpdateBudget()` | — | Invalida `['budgets']` (`exact: false`); toast `Orçamento atualizado` |
| `DELETE /budgets/:id` | `useDeleteBudget()` | — | Invalida `['budgets']` (`exact: false`); toast `Orçamento excluído` |
| `POST /budgets/copy` | `useCopyBudgets()` | — | Invalida `['budgets']` (`exact: false`); toast `Orçamentos copiados` quando `copiedCount > 0` |

## Contratos Principais (`src/features/budgets/types/budget.types.ts`)

### Envelope do Overview (`BudgetOverviewResponse`)
- `object: 'budget.overview'`
- `yearMonth: string` (`YYYY-MM`)
- `periodType: 'CURRENT' | 'PAST' | 'FUTURE'`
- `calendar: BudgetCalendar` (`timezone`, `referenceDate`, `daysInMonth`, `dayOfMonth`, `remainingDays`, `timeElapsedRatio`)
- `summary: BudgetSummary` (união discriminada por `summary.object`)
- `items: BudgetOverviewItem[]` (raízes orçadas com `subcategories[]` aninhadas + subcategorias órfãs com `category.parent !== null`)

### União Discriminada `BudgetSummary`

| `summary.object` | Tipo TS | Campos principais |
| --- | --- | --- |
| `'budget.summary.current'` | `BudgetSummaryCurrent` | `operationalBalanceCents`, `reserveBalanceCents`, `totalBudgetedCents`, `pendingExpensesCents`, `unspentBudgetsCents`, `committedTotalCents`, `safeToSpendCents`, `pendingIncomeCents`, `projectedSafeToSpendCents` |
| `'budget.summary.past'` | `BudgetSummaryPast` | `totalBudgetedCents`, `totalSpentEffectiveCents`, `totalCommittedPendingCents`, `totalConsumedCents`, `totalRemainingCents`, `totalExceededCents`, `netVarianceCents`, `budgetsCount`, `exceededBudgetsCount` |
| `'budget.summary.future'` | `BudgetSummaryFuture` | `totalBudgetedCents`, `unspentBudgetsCents`, `pendingExpensesCents`, `plannedOutflowCents`, `pendingIncomeCents`, `plannedBalanceCents` |

### DTOs e Respostas de Mutação
- **`CreateBudgetDto`:** `{ categoryId: string; yearMonth: string; limitCents: number }` → `BudgetItemResponse` (`object: 'budget.item'`, `201`).
- **`UpdateBudgetDto`:** `{ limitCents: number }` → `BudgetItemResponse` (`200`).
- **`CopyBudgetsDto`:** `{ sourceYearMonth: string; targetYearMonth: string }` → `BudgetCopyResultResponse` (`object: 'budget.copy_result'`, contadores `copiedCount`, `skippedCount`, `skippedExistingCount`, `skippedArchivedCount`, `skippedConflictCount`, listas `copied[]` e `skipped[]` com `reason: 'ALREADY_EXISTS' | 'ARCHIVED_CATEGORY' | 'PARENT_LIMIT_EXCEEDED' | 'LIMIT_BELOW_SUBCATEGORIES_SUM'`).

## Invalidações Cross-Feature por Prefixo Literal (Acíclicas)

Para evitar ciclos de importação com `src/features/budgets/`, os demais módulos invalidam `{ queryKey: ['budgets'], exact: false }` via suas próprias constantes de prefixo literal:

| Módulo origem | Constante de prefixo literal | Mutações que invalidam `['budgets']` |
| --- | --- | --- |
| `transactions` | `TRANSACTION_EXTERNAL_QUERY_KEY_PREFIXES.budgets` (`src/features/transactions/constants/transaction.constants.ts`) | Todas as mutações que chamam `useInvalidateTransactionData` (`create`, `balance-adjustment`, `update`, `confirm`, `delete`) |
| `accounts` | `ACCOUNT_EXTERNAL_QUERY_KEY_PREFIXES.budgets` (`src/features/accounts/constants/account.constants.ts`) | Todas as mutações que chamam `useInvalidateAccounts` (`create`, `update`, `archive`, `unarchive`, `set-default`) |
| `categories` | `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.budgets` (`src/features/categories/constants/category.constants.ts`) | Todas as mutações que chamam `useInvalidateCategories` (`create`, `update`, `promote`, `archive`, `unarchive`, `delete`, `delete-with-merge`) |
| `fiscal-notes` | `FISCAL_NOTES_EXTERNAL_QUERY_KEY_PREFIXES.budgets` (`src/features/fiscal-notes/constants/fiscal-notes.constants.ts`) | `useImportFiscalNote` (cria nova despesa atômica) |

## Códigos de Erro Mapeados (`src/shared/errors/`)

### 9 códigos `BUDGET_*`

| Código (`API_ERROR_CODES`) | Recuperação | Formatação dinâmica com `details` | Superfície principal |
| --- | --- | --- | --- |
| `INVALID_BUDGET` | `correct-fields` | — | `ApiErrorAlert` (`BudgetsPage`, `BudgetFormSheet`, `CopyBudgetsDialog`) |
| `BUDGET_COPY_SAME_MONTH` | `correct-fields` | — | `ApiErrorAlert` (`CopyBudgetsDialog`) |
| `BUDGET_NOT_FOUND` | `retry` | — | `ApiErrorAlert` (`BudgetFormSheet`, `BudgetDeleteDialog`) |
| `BUDGET_CATEGORY_NOT_FOUND` | `correct-fields` | — | `ApiErrorAlert` (`BudgetFormSheet`) |
| `BUDGET_ALREADY_EXISTS` | `correct-fields` | — | `ApiErrorAlert` (`BudgetFormSheet`) |
| `BUDGET_CATEGORY_INELIGIBLE` | `correct-fields` | — | `ApiErrorAlert` (`BudgetFormSheet`) |
| `BUDGET_CATEGORY_ARCHIVED` | `correct-fields` | — | `ApiErrorAlert` (`BudgetFormSheet`) |
| `BUDGET_PARENT_LIMIT_EXCEEDED` | `correct-fields` | Usa `details.availableForChildrenCents` e `details.parentLimitCents` para exibir disponível e teto do Pai em R$ | `ApiErrorAlert` (`BudgetFormSheet`) |
| `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM` | `correct-fields` | Usa `details.childrenSumCents` e `details.deficitCents` para exibir soma atual das subcategorias e déficit em R$ | `ApiErrorAlert` (`BudgetFormSheet`) |

### 4 códigos `CATEGORY_*` de integração com orçamentos

| Código (`API_ERROR_CODES`) | Recuperação | Formatação dinâmica com `details` | Superfície principal |
| --- | --- | --- | --- |
| `CATEGORY_HAS_BUDGETS` | `choose-target` | Usa `details.budgetsCount` (singular/plural) | `ApiErrorAlert` + CTA `Mover para outra categoria` em `CategoryDeleteDialogs` |
| `CATEGORY_MERGE_BUDGET_CONFLICT` | `choose-target` | Lista até 4 meses (`MM/AAAA` + `"e mais N"`) de `details.conflictingYearMonths` | `ApiErrorAlert` no diálogo de merge (`CategoryDeleteDialogs`) |
| `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED` | `choose-target` | Lista meses de `details.conflicts[].yearMonth` | `ApiErrorAlert` no diálogo de merge (`CategoryDeleteDialogs`) |
| `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED` | `correct-fields` | Lista meses de `details.conflicts[].yearMonth` | `ApiErrorAlert` em `CategoryFormSheet` |

### Contextos registrados em `ApiErrorContext` (`src/shared/errors/apiError.types.ts`)
- `'budgets.overview'`
- `'budgets.create'`
- `'budgets.update'`
- `'budgets.delete'`
- `'budgets.copy'`

## Fontes de Integração no Backend

- `personal-finance-backend:docs/integrations/budgets/README.md`
- `personal-finance-backend:docs/integrations/budgets/get-budgets-overview.md`
- `personal-finance-backend:docs/integrations/budgets/create-budget.md`
- `personal-finance-backend:docs/integrations/budgets/update-budget.md`
- `personal-finance-backend:docs/integrations/budgets/delete-budget.md`
- `personal-finance-backend:docs/integrations/budgets/copy-budgets.md`
- `personal-finance-backend:docs/integrations/categories/delete-category.md`
- `personal-finance-backend:docs/integrations/categories/delete-category-with-merge.md`
- `personal-finance-backend:docs/integrations/categories/update-category.md`
- `personal-finance-backend:docs/integrations/errors.md`
