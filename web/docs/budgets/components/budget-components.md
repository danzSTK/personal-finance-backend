---
area: budgets
type: component
status: current
last_reviewed: 2026-12-09
related:
  - ../README.md
  - ../concepts/budget-model-and-safe-to-spend.md
  - ../flows/manage-and-copy-budgets.md
  - ../decisions/pacing-sort-and-dashboard-widget.md
  - ../reference/api-and-contracts.md
---

# Arquitetura de Componentes de Orçamentos

Este documento mapeia a composição por Atomic Design, os donos de estado, a API pública e as fronteiras de dependência de `src/features/budgets/`.

## Árvore por Atomic Design (`src/features/budgets/components/`)

- **Pages:**
  - `BudgetsPage` (`components/pages/BudgetsPage.tsx`): composição da tela `/budgets`; sincroniza `?month=YYYY-MM` com `useSearchParams`, consome `useBudgetsOverview`, coordena `sortBy`, `statusFilter`, `expandedOverrides`, `isPastEditingUnlocked`, estados de modais/sheet (`sheetState`, `deleteState`, `isCopyDialogOpen`) e renderiza header com título `Orçamentos` (visível em desktop e mobile), `MonthYearPicker` padrão Danfy, menu overflow `ResponsiveActionMenu` (com `Copiar mês`), CTA primário compacto (`+` no mobile, `+ Novo orçamento` no desktop), banner de trava suave em `PAST`, `BudgetSummaryHero`, faixa horizontal rolável de filtros por status + seletor de ordenação, lista de `BudgetItemCard`, empty states e diálogos de mutação.
  - *Compositor fino de rota (em `src/app/pages/BudgetsRoutePage.tsx`):* envolve `<BudgetsPage />` em `<AuthAppShell activeSection="budgets" title="Orçamentos" subtitle="Limites mensais e saldo livre" />`, mantendo `budgets` sem dependência direta do layout de `auth`.
- **Templates:** não possui templates próprios; o layout autenticado é composto em `src/app/pages/BudgetsRoutePage.tsx`.
- **Organisms:**
  - `DashboardBudgetsWidget` (`components/organisms/DashboardBudgetsWidget.tsx`): card compacto exportado para `/dashboard`; consome `useBudgetsOverview(yearMonth)` para o `selectedPeriod` ativo, destaca `Safe-to-Spend` em largura total (ou fechamento/planejamento em `PAST`/`FUTURE`) com valores comprometidos em `text-state-expense`, lista até 3 alertas mais urgentes (`EXCEEDED`/`WARNING`) com contador de excedentes (ou confirmação positiva quando todos estão no ritmo, ou CTA `Definir limites` no empty state) e posiciona o atalho `Ver orçamentos` (`/budgets?month=YYYY-MM`) no rodapé. Vive em `organisms/` porque possui data fetching próprio via TanStack Query.
  - `BudgetItemCard` (`components/organisms/BudgetItemCard.tsx`): card de superfície única para categoria raiz ou subcategoria órfã (`Pai › Filha`); exibe `CategoryVisualBadge`, badge `Arquivada` quando aplicável, `BudgetPacingBadge`, valores consumidos/limite, `BudgetProgressBar`, linha de decisão (`BudgetDecisionCopy`: restante + cota diária em `CURRENT`, limite atingido ou estouro), frequência (`transactionCount` + `averageTicketCents`), deep link `/transactions`, menu de opções via `ResponsiveActionMenu` (dropdown no desktop, bottom sheet no mobile) e `Collapsible` interno com guia vertical `border-l-2 border-border` para `item.subcategories` (sem cards aninhados), resumo de alocação e atalho `+ Sub-limite`.
  - `BudgetFormSheet` (`components/organisms/BudgetFormSheet.tsx`): `Sheet` responsivo (`side={isMobile ? 'bottom' : 'right'}`, `rounded-t-3xl` no mobile, rodapé com botões `h-11 rounded-xl`) para criação (`POST /budgets`) e edição de limite (`PATCH /budgets/:id`) com React Hook Form + Zod (`budgetFormSchema` / `budgetEditSchema`), carregamento lazy de categorias `EXPENSE` (`useCategories` com `enabled: isOpen`), `CategoryCombobox`, modo escopado para sub-limite (`initialParentCategoryId`), banners de dica preventiva em tempo real (`computeBudgetHierarchyGuidance`), `CurrencyInput`, preservação de estado durante animação de fechamento, `ApiErrorAlert` inline e `applyApiFieldErrors`.
  - `BudgetDeleteDialog` (`components/organisms/BudgetDeleteDialog.tsx`): `AlertDialog` de confirmação de exclusão (`useDeleteBudget`) explicando que lançamentos não são alterados, exibindo aviso informativo (`parent-budget-subcategories-notice`) quando o orçamento pai possui sub-limites ativos que permanecerão independentes (e o valor não alocado que volta ao Saldo Livre), com botões `h-11 rounded-xl`, preservação de estado durante o fechamento e `ApiErrorAlert` inline para falhas (`budgets.delete`).
  - `CopyBudgetsDialog` (`components/organisms/CopyBudgetsDialog.tsx`): fluxo responsivo de cópia mensal idempotente (`useCopyBudgets`) — `Sheet` bottom-up (`side="bottom"`, `rounded-t-3xl`) no mobile e `Dialog` no desktop — com `MonthYearPicker` para mês de origem (padrão = mês anterior), proteção de mesmo mês, botões `h-11 rounded-xl` e tela de resultado detalhado com 4 contadores e lista de `skipped[]`.
- **Molecules:**
  - `BudgetProgressBar` (`components/molecules/BudgetProgressBar.tsx`): barra de progresso acessível (`role="progressbar"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`, `aria-label`) em 2 camadas (`effective-bar` sólido + `pending-bar` translúcido), marcador vertical do dia (`time-marker` em `CURRENT`) e legenda opcional de decomposição (`pagos` / `pendentes` / `Dia X de Y`).
  - `BudgetSummaryHero` (`components/molecules/BudgetSummaryHero.tsx`): hero adaptativo puramente apresentacional que faz narrowing por `overview.summary.object` (`budget.summary.current`, `budget.summary.past`, `budget.summary.future`), com carrossel horizontal (`snap-x`) de tiles compactos no mobile, valores comprometidos (`Contas pendentes`, `Envelopes restantes`, `Comprometido total`) em `text-state-expense`, e separação visual estrita de `projectedSafeToSpendCents` e `reserveBalanceCents` (`Fora do saldo livre`) em relação a `safeToSpendCents`.
- **Atoms:**
  - `BudgetPacingBadge` (`components/atoms/BudgetPacingBadge.tsx`): pill semântica (`variant="outline"`) que combina ícone Lucide, rótulo PT-BR (`Estourado`, `Atenção` / `Ritmo acelerado`, `No ritmo`, `Limite atingido`) e tokens Danfy Dark (`state-expense`, `state-warning`, `state-income`, `state-info`), em variantes padrão e `compact`.

## API Pública (`src/features/budgets/index.ts`)

Consumidores externos devem importar exclusivamente via `@/features/budgets`:

- **Componentes:** `BudgetsPage`, `DashboardBudgetsWidget` (`DashboardBudgetsWidgetProps`).
- **Hooks:** `useBudgetsOverview` (`UseBudgetsOverviewOptions`).
- **Constantes:** `BUDGET_API_ENDPOINTS`, `BUDGET_QUERY_KEYS`.
- **Utilitários:** `isValidYearMonthString`, `yearMonthToString`.
- **Tipos:** `BudgetCalendar`, `BudgetCategoryParentProjection`, `BudgetCategoryProjection`, `BudgetCopyCopiedItem`, `BudgetCopyResultResponse`, `BudgetCopySkipReason`, `BudgetCopySkippedItem`, `BudgetItemResponse`, `BudgetOverviewItem`, `BudgetOverviewResponse`, `BudgetPacingStatus`, `BudgetPeriodType`, `BudgetSummary`, `BudgetSummaryCurrent`, `BudgetSummaryFuture`, `BudgetSummaryPast`, `CopyBudgetsDto`, `CreateBudgetDto`, `UpdateBudgetDto`, `BudgetDeleteState`, `BudgetSheetState`, `BudgetSortOption`, `BudgetStatusFilter`.

## Donos de Estado, Dados e Side Effects

- **Server state (TanStack Query):**
  - `BudgetsPage` e `DashboardBudgetsWidget`: `useBudgetsOverview(yearMonth)`.
  - `BudgetFormSheet`: `useCategories` (lazy com `enabled: isOpen`), `useCreateBudget`, `useUpdateBudget`.
  - `BudgetDeleteDialog`: `useDeleteBudget`.
  - `CopyBudgetsDialog`: `useCopyBudgets`.
- **URL state (`useSearchParams`):** `?month=YYYY-MM` em `BudgetsPage`, validado por `isValidYearMonthString` e manipulado por `parseYearMonthString` / `shiftYearMonthString` / `yearMonthToString`.
- **Client state local:**
  - `BudgetsPage`: `sortBy` (default `'pacing'`), `statusFilter` (default `'ALL'`), `expandedOverrides` (`Record<string, boolean>`), `isPastEditingUnlocked` (default `false`), `sheetState`, `deleteState`, `isCopyDialogOpen`.
  - `CopyBudgetsDialog`: `sourceYearMonth`, `result` (`BudgetCopyResultResponse | null`).
- **Formulários e validação (`src/features/budgets/schemas/budget.schema.ts`):** React Hook Form + Zod em `BudgetFormSheet` com `budgetFormSchema` (`categoryId` UUID + `limitCents` inteiro positivo até `Number.MAX_SAFE_INTEGER`) e `budgetEditSchema` (`limitCents`).

## Dependências (`shared` e Cross-Feature)

- **Próprios do módulo:** `src/features/budgets/{api,constants,schemas,types,utils,components}/*`.
- **Shared (`src/shared/`):** `CurrencyInput`, `ApiErrorAlert`, `MonthYearPicker`, `ResponsiveActionMenu`, `useIsMobile`, primitivos Shadcn/UI (`AlertDialog`, `Badge`, `Button`, `Card`, `Collapsible`, `Dialog`, `Label`, `Select`, `Sheet`, `Skeleton`), `cn`, `use-toast`, `dateOnly` (`formatMonthYearLabel`, `getCurrentYearMonth`, `getMonthEndDateOnly`, `getMonthStartDateOnly`, `shiftYearMonth`), `formatCurrencyFromCents` e `src/shared/errors/*` (`resolveApiError`, `applyApiFieldErrors`).
- **Cross-feature (públicas e dívidas registradas):**
  - `@/features/categories` (barrel público estrito): `useCategories`, `CategoryCombobox`, `CategoryVisualBadge`, `filterActiveCategoryTree`, `normalizeCategoryTree`, `buildCategoryLookup`, `getCategoryColorOption`, `getCategoryIconOption`, `Category`, `CategoryTreeItem`.
  - `@/features/auth/api/auth.api` (`api` — dívida técnica registrada `DT-01` em `docs/architecture/module-boundaries.md`).

## Limites de Importação e Pontos de Extensão

- Módulos consumidores (`src/app/pages/BudgetsRoutePage.tsx`, `DashboardPage.tsx`) devem importar apenas de `@/features/budgets`.
- Novos widgets ou cards que façam chamadas TanStack Query devem ser criados em `components/organisms/`, nunca em `molecules/` ou `atoms/`.
- Qualquer novo componente ou variação visual deve usar exclusivamente tokens semânticos Danfy Dark (`bg-card`, `border-border`, `bg-secondary`, `state-income`, `state-expense`, `state-warning`, `state-info`), preservando a regra de que `LIMIT_REACHED` nunca usa `state-expense` ou `destructive`.
