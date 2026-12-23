---
area: budgets
type: flow
status: current
last_reviewed: 2026-12-09
related:
  - ../README.md
  - ../concepts/budget-model-and-safe-to-spend.md
  - ../decisions/pacing-sort-and-dashboard-widget.md
  - ../components/budget-components.md
  - ../reference/api-and-contracts.md
  - ../../categories/reference/api-and-contracts.md
---

# Gestão Mensal, Cópia Idempotente e Integração de Ciclo de Vida

Este documento descreve os fluxos operacionais completos de consulta mensal em `/budgets`, criação/edição/exclusão de limites, desbloqueio retroativo de meses encerrados, cópia idempotente entre competências, drill-down para transações e proteção de ciclo de vida na tela `/categories`.

## Atores, Pré-condições e Pontos de Entrada

- **Ator:** usuário autenticado com e-mail verificado (`PrivateRoute`).
- **Rotas frontend:** `/budgets` (com query param opcional `?month=YYYY-MM`), `/dashboard` (via `DashboardBudgetsWidget`), `/transactions` (destino de drill-down) e `/categories` (integração de exclusão/merge/movimentação).
- **Pontos de entrada:**
  - Sidebar desktop (**Orçamentos** → `/budgets`).
  - Barra inferior mobile (**Orçamentos** → `/budgets`, no lugar de `Contas`).
  - Card `DashboardBudgetsWidget` na `/dashboard` (**Ver orçamentos** ou **Definir limites** → `/budgets?month=YYYY-MM`).

## Fluxo Principal — Consulta Mensal e URL Sync (`?month=YYYY-MM`)

```mermaid
flowchart LR
  Entry["Acesso a /budgets"] --> Parse["Lê ?month da URL"]
  Parse -- "Ausente ou inválido" --> FetchDefault["GET /budgets (sem yearMonth)"]
  Parse -- "YYYY-MM válido" --> FetchMonth["GET /budgets?yearMonth=YYYY-MM"]
  FetchDefault --> Resolve["Backend resolve mês via users.timezone"]
  FetchMonth --> Render["Renderiza BudgetSummaryHero + Lista"]
  Resolve --> Render
  Render --> Nav["Troca de mês (MonthYearPicker)"]
  Nav --> UpdateURL["Atualiza ?month=YYYY-MM e reseta filtros/unlock"]
  UpdateURL --> FetchMonth
```

1. `BudgetsPage` lê `searchParams.get('month')` e valida com `isValidYearMonthString` (`/^[1-9]\d{3}-(0[1-9]|1[0-2])$/`).
2. Quando ausente ou inválido, chama `useBudgetsOverview(undefined)` (`GET /budgets`), garantindo que o mês corrente respeite `users.timezone` no backend sem risco de virada incorreta de fuso no navegador.
3. Ao navegar entre meses pelo `MonthYearPicker` padrão Danfy, `handleYearMonthChange` atualiza `?month=YYYY-MM` na URL e reseta `isPastEditingUnlocked`, `expandedOverrides` e `statusFilter` para `'ALL'`.
4. Com o overview carregado, a tela renderiza:
   - `BudgetSummaryHero` discriminado por `summary.object` (`current` / `past` / `future`) — exibido **mesmo quando `items.length === 0`**, porque saldo operacional, contas pendentes e receitas previstas existem independentemente de haver envelopes configurados.
   - Pills de filtro por status (`Todos`, `Estourado`, `Atenção`, `No ritmo`, `Limite atingido`) em faixa horizontal rolável no mobile com contadores calculados sobre pais e subcategorias (`countBudgetsByStatus`), além do seletor de ordenação (`Urgência (Pacing)`, `Ordem das categorias`, `Maior consumo`).
   - Lista de `BudgetItemCard` com subcategorias expansíveis e deep links para lançamentos.

## Fluxo — Trava Suave em Mês Encerrado (`PAST`)

1. Quando `overview.periodType === 'PAST'`, `BudgetsPage` exibe o badge `Mês encerrado` e o banner `past-period-banner` informando que a edição está bloqueada para proteger o histórico.
2. Enquanto `isPastEditingUnlocked === false` (`isEditingLocked === true`), as ações `Copiar mês` (no menu overflow `ResponsiveActionMenu`), `Novo orçamento`, `Criar primeiro orçamento`, `Copiar do mês anterior` e as ações mutáveis do menu do card (`ResponsiveActionMenu`: `Editar limite`, `Adicionar sub-limite`, `Excluir orçamento`) permanecem desabilitadas; apenas `Ver lançamentos` segue habilitado.
3. Clicar em **Desbloquear edição retroativa** libera temporariamente todas as ações na competência visualizada e alterna o banner para o botão **Bloquear edição**.
4. Qualquer mudança de `activeYearMonth` reativa automaticamente o bloqueio (`isPastEditingUnlocked = false`).

## Fluxo — Criar e Editar Orçamento (`BudgetFormSheet`)

1. **Abertura:**
   - **Criar global:** botão `Novo orçamento` (`+` compacto no mobile, ou `Criar primeiro orçamento` no empty state) abre `BudgetFormSheet` com `mode: 'create'`.
   - **Criar sub-limite:** botão `+ Sub-limite` ou item `Adicionar sub-limite` no menu `ResponsiveActionMenu` de uma Categoria Pai ativa abre `BudgetFormSheet` com `mode: 'create'` e `initialParentCategoryId`, restringindo o `CategoryCombobox` às subcategorias ativas ainda não orçadas daquela Pai.
   - **Editar limite:** item `Editar limite` abre `BudgetFormSheet` com `mode: 'edit'` e `item`. `categoryId` e `yearMonth` aparecem em bloco informativo imutável.
2. **Carregamento lazy e elegibilidade:** `useCategories({ page: 1, limit: 100, type: 'EXPENSE', search: '', includeArchived: false }, { enabled: isOpen })` carrega somente ao abrir o sheet, filtrando categorias elegíveis (`EXPENSE`, ativas, não sistema, editáveis e visíveis em gestão) e omitindo categorias que já possuem orçamento no mês (`getBudgetedCategoryIds`).
3. **Dica preventiva de teto hierárquico em tempo real (`computeBudgetHierarchyGuidance`):**
   - **Subcategoria cuja Pai possui orçamento no mês:** exibe banner informativo com `Disponível no teto de <Pai>: R$ X (Teto da categoria principal: R$ Y)` e alerta em `state-warning` se o valor digitado exceder o disponível.
   - **Categoria Pai com subcategorias já orçadas no mês:** exibe banner com `Soma das subcategorias neste mês: R$ Z` e alerta em `state-warning` se o valor digitado ficar abaixo dessa soma.
4. **Submissão e erros:**
   - Validação cliente via `budgetFormSchema` / `budgetEditSchema` (`limitCents` inteiro positivo, `categoryId` UUID na criação).
   - Chama `POST /budgets` (`useCreateBudget`) ou `PATCH /budgets/:id` (`useUpdateBudget`). Em sucesso, invalida `['budgets']` (`exact: false`), exibe toast de confirmação e fecha o sheet.
   - Em erro (`400`/`409`/`422`), `resolveApiError` formata mensagens PT-BR ricas usando `details` (`availableForChildrenCents`, `parentLimitCents`, `childrenSumCents`, `deficitCents`), exibindo `ApiErrorAlert` inline e aplicando erros de campo via `applyApiFieldErrors`.

## Fluxo — Excluir Orçamento (`BudgetDeleteDialog`)

1. Ao escolher **Excluir orçamento** no `ResponsiveActionMenu` de um card (inclusive para categorias arquivadas, desde que a edição não esteja bloqueada em `PAST`), abre-se um `AlertDialog` explicando que apenas o limite da categoria naquela competência é removido e que **nenhum lançamento será alterado**. Quando o orçamento excluído for uma Categoria Pai com sub-limites ativos no mês, o diálogo exibe também um aviso informativo (`parent-budget-subcategories-notice`) indicando que os sub-limites continuarão ativos de forma independente e quanto de valor não alocado volta ao Saldo Livre.
2. A confirmação chama `DELETE /budgets/:id` (`useDeleteBudget`), invalida `['budgets']` (`exact: false`), exibe toast e fecha o diálogo. Falhas permanecem visíveis inline via `ApiErrorAlert` (`budgets.delete`).

## Fluxo — Cópia Mensal Idempotente (`CopyBudgetsDialog`)

1. Clicar em **Copiar mês** (ou **Copiar do mês anterior**) abre `CopyBudgetsDialog` com `sourceYearMonth` pré-selecionado para o mês imediatamente anterior (`shiftYearMonthString(targetYearMonth, -1)`) e `targetYearMonth` fixo na competência atual.
2. O usuário pode escolher qualquer outra competência de origem via `MonthYearPicker`; selecionar o mesmo mês de destino desabilita o envio e exibe alerta inline (e o backend também protege com `BUDGET_COPY_SAME_MONTH`).
3. Ao confirmar, `useCopyBudgets` chama `POST /budgets/copy` e invalida `['budgets']` (`exact: false`).
4. O diálogo transiciona para a visão **Resultado da cópia**, apresentando:
   - 4 contadores: `Copiados` (`copiedCount`), `Já existentes` (`skippedExistingCount`), `Arquivadas` (`skippedArchivedCount`) e `Conflitos` (`skippedConflictCount`).
   - Estado explicativo quando origem não tinha orçamentos (`copiedCount === 0 && skippedCount === 0`).
   - Lista detalhada de `skipped[]` com categoria, limite original, badge traduzido (`BUDGET_COPY_SKIP_REASON_LABELS` para `ALREADY_EXISTS`, `ARCHIVED_CATEGORY`, `PARENT_LIMIT_EXCEEDED`, `LIMIT_BELOW_SUBCATEGORIES_SUM`) e `message` explicativa.

## Fluxo — Deep Link para Lançamentos (`/transactions`)

Cada card (Pai e subcategoria) gera URL via `buildBudgetTransactionsUrl(item)`:

```text
/transactions?view=EXPENSE&categoryId=<categoryId>&dateFrom=<YYYY-MM-01>&dateTo=<YYYY-MM-lastDay>
```

Como `TransactionsPage` adota `includeSubcategories=true` por padrão para categorias raiz, clicar em **Ver lançamentos** em uma Categoria Pai lista tanto lançamentos diretos na Pai quanto os de suas subcategorias naquele mês; clicar em uma subcategoria filtra apenas aquela subcategoria.

## Fluxo — Proteção de Orçamentos no Ciclo de Vida de Categorias (`/categories`)

- **Exclusão simples (`DELETE /categories/:id`):** quando a categoria possui orçamentos vinculados, o backend retorna `409 CATEGORY_HAS_BUDGETS` com `details.budgetsCount`. Em `CategoryDeleteDialogs`, o `AlertDialog` exibe o `ApiErrorAlert` contextual e revela o botão **Mover para outra categoria**, permitindo abrir o fluxo de merge (`POST /categories/:id/delete-with-merge`) que move lançamentos e orçamentos compatíveis atomicamente.
- **Conflitos no merge (`POST /categories/:id/delete-with-merge`):**
  - `CATEGORY_MERGE_BUDGET_CONFLICT`: exibe inline no diálogo de merge os meses formatados (`MM/AAAA`) vindos em `details.conflictingYearMonths` onde origem e destino já possuem orçamento.
  - `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`: exibe inline os meses vindos em `details.conflicts[].yearMonth` onde o merge ultrapassaria o teto da Categoria Pai.
- **Movimentação de subcategoria (`PATCH /categories/:id`):** `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED` é exibido inline no `CategoryFormSheet` listando os meses em conflito vindos de `details.conflicts[].yearMonth`.

## Estados de Interface e Recuperação

| Estado | Comportamento observado | Recuperação / Próximo passo |
| --- | --- | --- |
| Loading | Skeleton proporcional ao `BudgetSummaryHero` + 3 cards em `/budgets`; skeleton compacto em `DashboardBudgetsWidget` | Aguarda resolução de `useBudgetsOverview` |
| Empty (mês sem orçamentos) | Preserva `BudgetSummaryHero` acima de card vazio explicativo | CTAs **Criar primeiro orçamento** e **Copiar do mês anterior** (ou **Definir limites** no widget da Dashboard) |
| Empty (filtro sem resultados) | Card vazio *\"Nenhum orçamento com este status.\"* | Botão **Mostrar todos** (`setStatusFilter('ALL')`) |
| Pending | Botões desabilitados com `Loader2`, fechamento de modal/sheet travado durante envio | Preserva dados preenchidos evitando duplo envio |
| Success | Invalidação de `['budgets']` (`exact: false`) + toast contextual (exceto cópia com 0 copiados, que mostra o relatório no diálogo) | Recarrega automaticamente Hero, lista e widget |
| Error | `ApiErrorAlert` inline na página, widget, sheet ou diálogo com copy PT-BR enriquecida por `details` | Botão `Tentar novamente`, correção de campo (`applyApiFieldErrors`) ou escolha de outro destino |

## Segurança e Privacidade

- Autenticação exclusivamente por cookies HttpOnly via instância `api`; nenhum `userId` é enviado nos DTOs.
- Parâmetro de URL `?month=YYYY-MM` aceita apenas formato estrito `YYYY-MM`, nunca contendo dados sensíveis ou tokens.
- Mensagens de erro nunca expõem payloads brutos ou detalhes internos de infraestrutura; utilizam apenas campos tipados esperados em `details`.

## Consumo de Backend

| Operação | Autenticação | Contrato relevante | Efeito / Cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `GET /budgets` / `GET /budgets?yearMonth=YYYY-MM` | Cookie HttpOnly | `yearMonth?: string` → `BudgetOverviewResponse` | Query `['budgets', 'overview', yearMonth ?? 'current']` (`staleTime: 30_000`) | `INVALID_BUDGET`, erros de rede → `ApiErrorAlert` com retry | `personal-finance-backend:docs/integrations/budgets/get-budgets-overview.md` |
| `POST /budgets` | Cookie HttpOnly | `CreateBudgetDto` → `BudgetItemResponse` (`201`) | Invalida `['budgets']` (`exact: false`) | `BUDGET_ALREADY_EXISTS`, `BUDGET_CATEGORY_NOT_FOUND`, `BUDGET_CATEGORY_INELIGIBLE`, `BUDGET_CATEGORY_ARCHIVED`, `BUDGET_PARENT_LIMIT_EXCEEDED`, `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM`, `VALIDATION_ERROR` | `personal-finance-backend:docs/integrations/budgets/create-budget.md` |
| `PATCH /budgets/:id` | Cookie HttpOnly | `UpdateBudgetDto` → `BudgetItemResponse` (`200`) | Invalida `['budgets']` (`exact: false`) | `BUDGET_NOT_FOUND`, `BUDGET_CATEGORY_ARCHIVED`, `BUDGET_PARENT_LIMIT_EXCEEDED`, `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM`, `VALIDATION_ERROR` | `personal-finance-backend:docs/integrations/budgets/update-budget.md` |
| `DELETE /budgets/:id` | Cookie HttpOnly | `204 No Content` | Invalida `['budgets']` (`exact: false`) | `BUDGET_NOT_FOUND` → `ApiErrorAlert` inline | `personal-finance-backend:docs/integrations/budgets/delete-budget.md` |
| `POST /budgets/copy` | Cookie HttpOnly | `CopyBudgetsDto` → `BudgetCopyResultResponse` (`200`) | Invalida `['budgets']` (`exact: false`) | `BUDGET_COPY_SAME_MONTH`, `INVALID_BUDGET`, `VALIDATION_ERROR` + relatório `skipped[]` | `personal-finance-backend:docs/integrations/budgets/copy-budgets.md` |
