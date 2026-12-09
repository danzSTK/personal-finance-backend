---
area: budgets
type: concept
status: current
last_reviewed: 2026-12-08
related:
  - ../README.md
  - ../flows/manage-and-copy-budgets.md
  - ../decisions/pacing-sort-and-dashboard-widget.md
  - ../components/budget-components.md
  - ../reference/api-and-contracts.md
---

# Modelo de Orçamento, Pacing, Hierarquia e Safe-to-Spend

Um **orçamento mensal** na Danfy representa um limite de despesa (`limitCents > 0`) atribuído a uma categoria ou subcategoria de despesa (`EXPENSE`) gerenciável do usuário em uma competência `YYYY-MM`. O frontend **não** recalcula regras financeiras de agregação nem o calendário do usuário no cliente: todos os totais, proporções, status de Pacing e o painel `Safe-to-Spend` são calculados pelo backend em `GET /budgets` usando `users.timezone` e apenas apresentados, ordenados e filtrados pela UI.

## Identidade, Ownership e Fonte de Verdade

- **Identidade:** cada orçamento possui UUID próprio (`id`) e unicidade lógica por `(userId, categoryId, yearMonth)` — nunca existe mais de um orçamento para a mesma categoria no mesmo mês.
- **Fonte de verdade:**
  - **Backend (TanStack Query):** `GET /budgets` / `GET /budgets?yearMonth=YYYY-MM` é a fonte canônica de `yearMonth` corrente, `periodType`, `calendar`, `summary` e `items`.
  - **URL query string (`?month=YYYY-MM`):** governa qual competência o usuário está inspecionando em `/budgets`. Quando ausente ou inválida (`!isValidYearMonthString`), o cliente omite `yearMonth` na chamada e adota o `overview.yearMonth` devolvido pelo backend.
  - **Estado derivado local:** ordenação (`sortBy`), filtro de status (`statusFilter`), expansão de subcategorias (`expandedOverrides`) e desbloqueio temporário de edição retroativa (`isPastEditingUnlocked`).
- **Regra de representação monetária e temporal:** todos os valores chegam e são enviados em centavos inteiros (`*Cents`), formatados com `formatCurrencyFromCents` e renderizados com a classe `.numeric` (`tabular-nums`). Competências usam sempre `YYYY-MM` (`BUDGET_YEAR_MONTH_REGEX`) e nunca objetos `Date` nativos com fuso local para deslocamento de mês.
- **Elegibilidade de categorias:** apenas categorias com `type === 'EXPENSE'`, `!isArchived`, `!isSystem`, `isEditable` e `isVisibleInManagement` podem receber novos orçamentos. O cliente nunca envia `userId` no payload.

## Estados Temporais da Competência (`BudgetPeriodType`)

O backend classifica cada `yearMonth` em relação à data de referência no fuso do usuário (`calendar.timezone` / `calendar.referenceDate`) e devolve um resumo discriminado pelo campo `summary.object`:

| `periodType` | `summary.object` | Significado no produto | Comportamento no frontend |
| --- | --- | --- | --- |
| `CURRENT` | `budget.summary.current` | Mês em andamento | Hero **Livre para gastar hoje** (`safeToSpendCents`), barra com marcador vertical do dia (`calendar.timeElapsedRatio`), cota diária (`dailyAllowanceCents`) e edição livre. |
| `PAST` | `budget.summary.past` | Mês encerrado | Hero de **Fechamento histórico** (`netVarianceCents`, `exceededBudgetsCount / budgetsCount`), sem marcador do dia e sem cota diária; ações mutáveis bloqueadas atrás da trava suave *\"Desbloquear edição retroativa\"*. |
| `FUTURE` | `budget.summary.future` | Mês futuro em planejamento | Hero de **Planejamento** (`plannedBalanceCents`, `pendingIncomeCents`, `plannedOutflowCents`), badge `Planejamento`, sem marcador do dia e edição livre para planejar ou copiar meses. |

## Fórmula e Decomposição do `Safe-to-Spend` (`CURRENT`)

No mês atual (`budget.summary.current`), o painel principal responde quanto do saldo operacional disponível hoje é realmente livre para gastar sem comprometer contas a pagar nem envelopes de orçamento restantes:

$$
\text{committedTotalCents} = \text{pendingExpensesCents} + \text{unspentBudgetsCents}
$$

$$
\text{safeToSpendCents} = \text{operationalBalanceCents} - \text{committedTotalCents}
$$

$$
\text{projectedSafeToSpendCents} = \text{safeToSpendCents} + \text{pendingIncomeCents}
$$

Regras visuais e semânticas preservadas no cliente (`BudgetSummaryHero` e `DashboardBudgetsWidget`):

1. **Separação estrita do dinheiro livre:** `safeToSpendCents` destaca-se em `text-state-income` quando `>= 0` e em `text-state-expense` com badge de déficit (`Déficit a cobrir` no Hero / `Déficit` no widget) quando `< 0`.
2. **Receitas pendentes nunca inflam o saldo livre de hoje:** `pendingIncomeCents` e `projectedSafeToSpendCents` aparecem em bloco secundário separado (*\"Projetado c/ receitas pendentes\"*), deixando claro que ainda não entraram em conta.
3. **Reserva (`INVESTMENT`) sempre isolada:** `reserveBalanceCents` aparece em bloco informativo separado por borda (`border-border`), em tom neutro (`text-foreground`) e com rótulo explícito *\"Fora do saldo livre\"* (`Reserva (Investimentos)`).

## Progresso em 2 Camadas e Marcador do Dia

Cada orçamento expõe `spentEffectiveCents` (despesas efetivadas), `committedPendingCents` (despesas pendentes no mês) e `consumedTotalCents = spentEffectiveCents + committedPendingCents`:

- **Camada 1 (efetivado):** barra sólida proporcional a `spentEffectiveCents / limitCents` (limitada visualmente a 100%).
- **Camada 2 (pendente):** segmento translúcido (`*/45` do mesmo token semântico) imediatamente após a camada sólida, limitado ao espaço restante até 100% da largura.
- **Legenda de decomposição:** quando `committedPendingCents > 0` na barra expandida, exibe `R$ X pagos` + `R$ Y pendentes` e, em `CURRENT`, `Dia X de Y (Z% do mês)`.
- **Marcador vertical do dia (`timeElapsedRatio`):** renderizado **apenas** quando `periodType === 'CURRENT'` e `0 < calendar.timeElapsedRatio <= 1`, posicionado em `left: ${timeElapsedRatio * 100}%` para permitir comparação imediata entre % consumida e % decorrida do mês.

## Regras de Pacing e Ordenação por Urgência

O backend classifica cada orçamento em 4 estados (`BudgetPacingStatus`), sempre pareados no frontend com ícone + texto PT-BR + token semântico Danfy Dark (nunca dependendo apenas de cor):

| `status` | Rótulo na UI | Token semântico | Regra / Semântica de produto |
| --- | --- | --- | --- |
| `EXCEEDED` | `Estourado` | `state-expense` | `consumedTotalCents > limitCents` (`exceededCents > 0`). |
| `WARNING` | `Atenção` ou `Ritmo acelerado` | `state-warning` | Próximo do teto (`>= 80%`) ou queimando acima do ritmo do mês. Quando `periodType === 'CURRENT'` e `consumedRatio < 0.8` (`isBudgetAcceleratingWarning`), o badge expandido exibe `Ritmo acelerado`. |
| `ON_TRACK` | `No ritmo` | `state-income` | Consumo dentro do ritmo esperado para a altura do mês. |
| `LIMIT_REACHED` | `Limite atingido` | `state-info` | `consumedTotalCents === limitCents` (100% exato, sem estouro). **Nunca** usa `state-expense` ou `destructive` — atingir exatamente o limite planejado (ex.: aluguel fixo) não é erro nem estouro. |

### Ordenação padrão (`sortBudgetItems`)

- **Padrão (`'pacing'` — `Urgência (Pacing)`):** ordena por prioridade `EXCEEDED (0) → WARNING (1) → ON_TRACK (2) → LIMIT_REACHED (3)`.
  - Para Categorias Pai com subcategorias orçadas, a prioridade efetiva do bloco (`getEffectivePacingPriority`) é a **maior urgência** entre o próprio Pai e todas as suas subcategorias — garantindo que uma subcategoria estourada ou em atenção suba seu grupo para o topo.
  - Desempates: prioridade própria do item → maior `consumedRatio` → ordem original devolvida pelo backend (estável).
  - As subcategorias internas de cada Pai são ordenadas recursivamente pelo mesmo critério.
- **Alternativas selecionáveis:** `'category'` (*Ordem das categorias*, preserva a ordem original do backend) e `'consumed'` (*Maior consumo*, maior `consumedRatio`, desempate por maior `consumedTotalCents`).

## Hierarquia Pai → Subcategorias, Filhas Avulsas e Categorias Arquivadas

- **Pai e subcategorias no mesmo bloco:** quando uma Categoria Pai possui orçamento e uma ou mais subcategorias também possuem orçamento no mês, `GET /budgets` retorna as filhas em `item.subcategories` junto com `subcategoriesAllocatedCents` e `subcategoriesUnallocatedCents`. A UI renderiza um único `BudgetItemCard` com `Collapsible` interno e guia vertical (`border-l-2 border-border`), **sem cards aninhados**.
- **Invariante de teto hierárquico:** a soma dos limites das subcategorias orçadas de um Pai nunca pode exceder o `limitCents` do Pai naquele mês (`BUDGET_PARENT_LIMIT_EXCEEDED` / `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM`). O frontend antecipa esse limite em tempo real no `BudgetFormSheet` (`computeBudgetHierarchyGuidance`).
- **Auto-expansão inteligente:** um Pai com subcategorias inicia automaticamente expandido quando alguma subcategoria está em `EXCEEDED` ou `WARNING`, ou quando um filtro de status diferente de `ALL` está ativo (`shouldAutoExpandParent`).
- **Subcategorias orçadas avulsas (órfãs):** quando existe orçamento em uma subcategoria mas **não** há orçamento na Categoria Pai naquele mês, o backend devolve a subcategoria no nível raiz de `items[]` com `category.parent !== null`. A UI a renderiza no nível superior com breadcrumb `Pai › Filha` (`formatBudgetCategoryLabel(category, false)`).
- **Herança visual:** `resolveBudgetCategoryVisual` resolve cor e ícone com fallback `category.colorToken ?? category.parent?.colorToken` e `category.iconKey ?? category.parent?.iconKey`, renderizando `CategoryVisualBadge` de `@/features/categories`.
- **Categorias arquivadas (`category.isArchived === true`):** orçamentos históricos ou existentes de categorias arquivadas continuam visíveis com badge `Arquivada`, porém em modo **somente leitura para edição**: a ação `Editar limite` é ocultada (bem como `Adicionar sub-limite` em pais arquivados), mantendo apenas `Ver lançamentos` e `Excluir orçamento`.

## Relação com Outros Módulos

- **`categories`:** fornece a árvore de categorias `EXPENSE` elegíveis para criação (`useCategories`), o seletor pesquisável (`CategoryCombobox`) e a identidade visual (`CategoryVisualBadge`). Mutações de categorias (especialmente `delete-with-merge` e movimentação de `parentId`) respeitam os limites e conflitos de orçamentos existentes.
- **`transactions`:** toda criação, edição, confirmação, ajuste ou exclusão de lançamento impacta consumo efetivado/pendente e saldo operacional; cada orçamento oferece drill-down direto para `/transactions` filtrado na categoria e competência.
- **`accounts`:** saldo operacional (`CHECKING`, `WALLET`, etc.) e reserva (`INVESTMENT`) alimentam `BudgetSummaryHero` e `DashboardBudgetsWidget`.
- **`fiscal-notes`:** importação de NFC-e cria despesa e revalida `['budgets']`.
- **`auth`:** fornece `User.timezone` e hospeda `DashboardPage` (consumidor de `DashboardBudgetsWidget`) e `AuthAppShell` (navegação desktop/mobile).
