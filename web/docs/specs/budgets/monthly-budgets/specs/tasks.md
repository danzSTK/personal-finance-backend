---
area: budgets
type: spec
status: current
last_reviewed: 2026-12-08
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks — Orçamentos Mensais, Pacing e Painel Safe-to-Spend

## Wave 1 — Fundação, Erros, Contratos e Invalidações Cross-Module

- [x] **Task 1 — Shared Errors & Auth Timezone:** Adicionar 9 códigos `BUDGET_*` + 4 novos códigos `CATEGORY_*` em `src/shared/errors/apiErrorCodes.ts`, mapear mensagens PT-BR ricas com `details` e contextos `budgets.*` em `src/shared/errors/resolveApiError.ts`, cobrir com testes em `src/shared/errors/resolveApiError.test.ts`, e adicionar `timezone?: string` em `User` (`src/features/auth/types/auth.types.ts`).
- [x] **Task 2 — Budgets Core (Types, Constants, Schemas, Utils, API):** Criar `src/features/budgets/{types,constants,schemas,utils,api}` alinhados 100% à PR `#161`, incluindo `budget.utils.test.ts` e proxy `/budgets` em `vite.config.ts`.
- [x] **Task 3 — Cross-Feature Cache Invalidations & Categories Lifecycle:** Adicionar invalidação `['budgets']` por prefixo literal nas mutações de `transactions`, `accounts`, `categories` e `fiscal-notes`; atualizar `CategoryDeleteDialogs.tsx` para tratar `CATEGORY_HAS_BUDGETS` (transição/CTA de merge), `CATEGORY_MERGE_BUDGET_CONFLICT` e `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`; atualizar testes em `CategoryDeleteDialogs.test.tsx` e `CategoryFormSheet.test.tsx`.

## Wave 2 — UI de Orçamentos, Dashboard Widget e Navegação

- [x] **Task 4 — Atoms, Molecules & Dashboard Widget de Budgets:** Criar `BudgetPacingBadge.tsx`, `BudgetProgressBar.tsx` (+ teste), `BudgetSummaryHero.tsx` (+ teste) e `DashboardBudgetsWidget.tsx` (posicionado em `components/organisms/` por consumir `useBudgetsOverview`).
- [x] **Task 5 — Organisms de Budgets:** Criar `BudgetItemCard.tsx`, `BudgetFormSheet.tsx` (+ teste), `BudgetDeleteDialog.tsx` e `CopyBudgetsDialog.tsx` (+ teste).
- [x] **Task 6 — BudgetsPage, Barrel Público & RoutePage:** Criar `BudgetsPage.tsx` (+ teste), `src/features/budgets/index.ts` e `src/app/pages/BudgetsRoutePage.tsx`.
- [x] **Task 7 — Navegação (Desktop + Mobile Bottom Bar) & Dashboard Integration:** Registrar `/budgets` em `AUTH_ROUTES` e `src/app/routes/index.tsx`; atualizar `AuthAppShell.tsx` (sidebar desktop + substituir `Contas` por `Orçamentos` na bottom bar mobile e mover `Contas` para o menu `Mais`); integrar `DashboardBudgetsWidget` no `DashboardPage.tsx` com testes.

## Wave 3 — Verificação & Documentação Viva

- [x] **Task 8 — Verificação Completa:** Auditoria de tokens Danfy Dark e fronteiras acíclicas limpas, `npm run lint` (0 erros/warnings), `npx vitest run --maxWorkers=2` (`79/79` arquivos, `517/517` testes passando) e `npm run build` concluído com sucesso.
- [x] **Task 9 — Documentação Viva:** Criar `docs/budgets/{README.md,concepts/budget-model-and-safe-to-spend.md,flows/manage-and-copy-budgets.md,components/budget-components.md,reference/api-and-contracts.md,decisions/pacing-sort-and-dashboard-widget.md}` e `src/features/budgets/AGENTS.md`; atualizar `docs/architecture/module-boundaries.md`, `docs/categories/reference/api-and-contracts.md`, `docs/README.md` e marcar os 4 arquivos da spec como `status: current`.
