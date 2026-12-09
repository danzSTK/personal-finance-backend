# Módulo `budgets` — Instruções Locais

Este módulo gerencia os **Orçamentos Mensais**, o acompanhamento de **Pacing** e o painel **Safe-to-Spend (Saldo Livre)** em `/budgets`, além do card `DashboardBudgetsWidget` integrado à `/dashboard`, incluindo criação/edição com limites hierárquicos de 2 níveis, trava suave em meses encerrados e cópia idempotente entre competências.

## Documentação Obrigatória

Antes de planejar, editar ou revisar código neste módulo, leia:
- `docs/budgets/README.md` — Índice geral, cobertura e mapa de leitura do módulo.
- `docs/budgets/concepts/budget-model-and-safe-to-spend.md` — Estados temporais (`PAST`, `CURRENT`, `FUTURE`), fórmula `Safe-to-Spend`, barra em 2 camadas, regras de Pacing, hierarquia e categorias arquivadas.
- `docs/budgets/flows/manage-and-copy-budgets.md` — Navegação `?month=YYYY-MM`, CRUD com dica preventiva de teto, desbloqueio retroativo, cópia idempotente e integração com `/transactions` e `/categories`.
- `docs/budgets/decisions/pacing-sort-and-dashboard-widget.md` — Decisões vigentes (ordenação padrão por Pacing, widget na Dashboard, bottom bar mobile, trava suave, invalidação acíclica e `DashboardBudgetsWidget` em `organisms/`).
- `docs/budgets/components/budget-components.md` — Árvore Atomic Design, API pública `index.ts` e donos de estado.
- `docs/budgets/reference/api-and-contracts.md` — Endpoints `/budgets`, objetos discriminados `budget.summary.*`, query keys, invalidações cross-module e catálogo de erros.
- `docs/specs/budgets/monthly-budgets/specs/requirements.md` — Spec original de requisitos e aceite (`design.md`, `tasks.md`, `decisions.md` na mesma pasta).
- `docs/architecture/module-boundaries.md` — Limites entre módulos e dívidas técnicas registradas.

## Regras de Fronteira e Invariantes

- **Backend é a única fonte de verdade financeira e temporal:** nunca recalcule `Safe-to-Spend`, Pacing, médias ou mês corrente com `new Date()` local para substituir o retorno de `GET /budgets`. Quando `?month` estiver ausente ou inválido na URL, chame `GET /budgets` sem `yearMonth` e adote `overview.yearMonth` (calculado via `users.timezone`). Todos os valores monetários são inteiros em centavos (`*Cents`) e usam `.numeric`.
- **Exibição monetária e privacidade (`MoneyValue` / `useMoneyFormatter`):** toda exibição monetária em leitura deve usar `<MoneyValue />` (`@/shared/components/atoms/MoneyValue`) — com `scope="balance"` em `BudgetSummaryHero` (`Safe-to-Spend`, saldo reservado e totais agregados) e `scope="detail"` em `BudgetItemCard`, `DashboardBudgetsWidget`, `BudgetFormSheet`, `BudgetDeleteDialog` e `CopyBudgetsDialog` — e `useMoneyFormatter` (`@/shared/hooks/useMoneyPrivacy`) para strings (`title`/`aria-label`, como em `BudgetProgressBar`), mantendo porcentagens, barras de progresso e contagens sempre visíveis e `CurrencyInput` sem máscara durante edição.
- **Narrowing estrito de `summary.object`:** discrimine sempre `budget.summary.current`, `budget.summary.past` e `budget.summary.future`. Nunca some `reserveBalanceCents` (`INVESTMENT`) nem `pendingIncomeCents` dentro de `safeToSpendCents`; mantenha ambos em blocos visualmente separados.
- **Semântica Danfy Dark e Pacing sem falso alarme:** use exclusivamente tokens semânticos (`bg-card`, `border-border`, `bg-secondary`, `state-income`, `state-expense`, `state-warning`, `state-info`) — nunca cores hardcoded nem paletas Tailwind brutas. `LIMIT_REACHED` (100% exato) usa **sempre** `state-info`, jamais `state-expense` ou `destructive`. Todo status de Pacing deve combinar ícone + texto PT-BR + cor.
- **Hierarquia sem cards aninhados e categorias arquivadas somente leitura:** subcategorias orçadas sob uma Categoria Pai orçada vivem dentro de `Collapsible` com `border-l-2 border-border` no mesmo `BudgetItemCard`. Subcategorias órfãs exibem `Pai › Filha`. Categorias com `isArchived === true` não podem ter limite editado nem receber sub-limites (apenas `Ver lançamentos` e `Excluir orçamento`).
- **Trava suave em `PAST`:** em `periodType === 'PAST'`, mantenha ações mutáveis bloqueadas até clique explícito em *\"Desbloquear edição retroativa\"* e resete o estado ao trocar de competência.
- **Atomic Design rigoroso:** `atoms/` (`BudgetPacingBadge`) e `molecules/` (`BudgetProgressBar`, `BudgetSummaryHero`) não fazem data fetching nem mutações. `DashboardBudgetsWidget` pertence a `components/organisms/` porque consome `useBudgetsOverview`.
- **Fronteiras de importação e prevenção de ciclos:**
  - Importe de `categories` **exclusivamente** via barrel público `@/features/categories`.
  - **Proibido** importar de `transactions`, `accounts`, `fiscal-notes`, `notifications` ou `AuthAppShell` (a composição de layout ocorre em `src/app/pages/BudgetsRoutePage.tsx`). O único import de `auth` tolerado é `api` de `@/features/auth/api/auth.api` (`DT-01`).
  - Consumidores externos (`BudgetsRoutePage`, `DashboardPage`) devem importar exclusivamente via barrel público `src/features/budgets/index.ts` (`@/features/budgets`).
- **Query keys e invalidação cross-module:** a raiz canônica é `BUDGET_QUERY_KEYS.budgets` (`['budgets'] as const`) e a chave do overview é `['budgets', 'overview', yearMonth ?? 'current']`. Mutações em `transactions`, `accounts`, `categories` e `fiscal-notes` invalidam `['budgets']` por prefixo literal — **não altere o prefixo `['budgets']` sem atualizar todos os `*_EXTERNAL_QUERY_KEY_PREFIXES.budgets`**.
- **Tratamento de erros (`src/shared/errors`):** use sempre `resolveApiError` com os contextos `'budgets.overview' | 'budgets.create' | 'budgets.update' | 'budgets.delete' | 'budgets.copy'`, `ApiErrorAlert` inline e `applyApiFieldErrors` em formulários. Preserve a formatação dinâmica com `details` para `BUDGET_PARENT_LIMIT_EXCEEDED` e `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM`.
- **Sincronização documental:** toda alteração em fluxos, contratos, endpoints, query keys, códigos de erro, componentes-chave ou invariantes exige atualização de `docs/budgets/` e deste `AGENTS.md` na mesma entrega.
