---
area: budgets
type: integration
status: current
related:
  - ./get-budgets-overview.md
  - ./manage-budgets.md
  - ./copy-budgets.md
  - ../../budgets/README.md
  - ../../budgets/decisions/monthly-budgets.md
  - ../errors.md
  - ../response-objects.md
  - ../date-and-time.md
---

# Budgets Integration

Este diretório descreve como o frontend deve consumir os endpoints HTTP do módulo `budgets` para exibir o painel mensal de orçamentos, Pacing e **Saldo Livre (`Safe-to-Spend`)**, além de criar, editar, excluir e copiar tetos mensais entre competências.

Para regras de negócio, decisões arquiteturais e demonstrações matemáticas completas, consulte [Budgets architecture](../../budgets/README.md) e [Orçamentos Mensais, Pacing e Safe-to-Spend](../../budgets/decisions/monthly-budgets.md).

## Autenticação, E-mail Verificado e CSRF

Todas as rotas de `budgets` exigem sessão autenticada via cookie HttpOnly (`accessToken`) e e-mail verificado (`EmailVerificationStatusGuard`).

Use sempre:

- `credentials: 'include'` no `fetch`;
- `withCredentials: true` no `axios`.

O `userId` é extraído exclusivamente da sessão autenticada; clientes nunca devem enviar `userId`.

Rotas mutáveis (`POST`, `PATCH` e `DELETE`) passam pela validação de origem (`OriginGuard` / `CSRF_ALLOWED_ORIGINS`).

## Mapa de Endpoints

| Método e Rota | Status | `object` da Resposta | Finalidade | Guia |
| --- | :---: | --- | --- | --- |
| `GET /budgets?yearMonth=YYYY-MM` | `200 OK` | `budget.overview` | Painel mensal completo: calendário, resumo discriminado (`CURRENT` / `PAST` / `FUTURE`) e árvore de orçamentos com Pacing | [Get budgets overview](./get-budgets-overview.md) |
| `POST /budgets` | `201 Created` | `budget.item` | Cria orçamento mensal (`limitCents > 0`) para categoria raiz ou subcategoria `EXPENSE` ativa | [Manage budgets](./manage-budgets.md) |
| `PATCH /budgets/:id` | `200 OK` | `budget.item` | Atualiza o teto (`limitCents`) de um orçamento existente cuja categoria esteja ativa | [Manage budgets](./manage-budgets.md) |
| `DELETE /budgets/:id` | `204 No Content` | — | Remove fisicamente um orçamento (permitido inclusive para categorias arquivadas e meses passados) | [Manage budgets](./manage-budgets.md) |
| `POST /budgets/copy` | `200 OK` | `budget.copy_result` | Copia orçamentos de `sourceYearMonth` para `targetYearMonth` de forma idempotente com relatório detalhado | [Copy budgets](./copy-budgets.md) |

## Fluxo Recomendado no Frontend

1. **Carregamento inicial da tela:** chame `GET /budgets` (sem `yearMonth`) para abrir automaticamente no mês corrente calculado no fuso horário do usuário (`users.timezone`), ou `GET /budgets?yearMonth=2026-12` ao navegar entre competências.
2. **Narrowing seguro do `summary`:** sempre inspecione `summary.object` (ou `periodType`) antes de renderizar os cards de topo:
   - `budget.summary.current` (`CURRENT`): exibe `safeToSpendCents`, `projectedSafeToSpendCents`, `operationalBalanceCents`, `reserveBalanceCents` e `committedTotalCents`.
   - `budget.summary.past` (`PAST`): exibe fechamento histórico (`totalBudgetedCents`, `totalConsumedCents`, `netVarianceCents`, `budgetsCount`, `exceededBudgetsCount`).
   - `budget.summary.future` (`FUTURE`): exibe planejamento (`totalBudgetedCents`, `pendingExpensesCents`, `plannedOutflowCents`, `pendingIncomeCents`, `plannedBalanceCents`).
3. **Renderização imediata sem depender do cache de `/categories`:** cada item em `items[]` e `subcategories[]` já traz a projeção mínima `category` (`id`, `displayName`, `colorToken`, `iconKey`, `isArchived`, `parent`). Isso garante exibição correta mesmo quando a categoria está arquivada ou fora da página atual de `GET /categories`.
4. **Revalidação após mutações (`POST`, `PATCH`, `DELETE`, `POST /budgets/copy`):**
   - `POST /budgets` e `PATCH /budgets/:id` retornam o formato enxuto `BudgetResponseDto` (`object: "budget.item"`), sem métricas de consumo nem `Safe-to-Spend`.
   - Após qualquer criação, edição, exclusão ou cópia de orçamento — **e também** após criar, editar, efetivar ou excluir transações ou contas — invalide/recarregue `GET /budgets?yearMonth=...` (ex.: `queryClient.invalidateQueries({ queryKey: ['budgets', yearMonth] })`).
5. **Subcategorias orçadas sem orçamento na Categoria Pai:** aparecem diretamente no nível raiz de `items[]` com `category.parent` preenchido e `subcategories: []`. Use `category.parent.displayName` para exibir o breadcrumb (ex.: `Moradia > Energia`) sem criar cards pai artificiais.
6. **Categorias arquivadas (`category.isArchived === true`):** permanecem visíveis em `GET /budgets` com consumo preservado, mas devem ser exibidas como **somente leitura** (desabilitar edição de `limitCents`; permitir apenas `DELETE /budgets/:id`).
7. **Integração com `categories`:** ao arquivar, excluir ou mesclar categorias na tela de Categorias, trate os novos códigos `409` (`CATEGORY_HAS_BUDGETS`, `CATEGORY_MERGE_BUDGET_CONFLICT`, `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`, `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`) descritos em [Error contract](../errors.md#categories).

## Dicas de UX para Meses Passados (`periodType === 'PAST'`)

- O backend **permite** `POST /budgets`, `PATCH /budgets/:id` e `DELETE /budgets/:id` em meses passados para suportar correções retroativas consistentes com `transactions` e destravar merges de categorias.
- Para evitar alterações acidentais no histórico já fechado, recomenda-se que o frontend:
  - exiba um indicador visual de *"Mês encerrado"* quando `periodType === 'PAST'`;
  - oculte ou bloqueie edição rápida por padrão atrás de um toggle explícito (*"Desbloquear edição retroativa"*) ou modal de confirmação antes de enviar `POST` / `PATCH` / `DELETE`.

## Transparência sobre `CREDIT_CARD` e `TRANSFER` `PENDING` na V1

- Compras `EXPENSE` em contas `CREDIT_CARD` consomem o orçamento da categoria (`spentEffectiveCents`, `committedPendingCents`, `remainingCents`), porém contas `CREDIT_CARD` não entram em `operationalBalanceCents` nem em `pendingExpensesCents` na V1.
- `pendingExpensesCents` e `pendingIncomeCents` consideram apenas transações `EXPENSE` e `INCOME` com `status = 'PENDING'` em contas operacionais ativas (`BANK` e `CASH` com `includeInTotal = true`), excluindo `TRANSFER` e `ADJUSTMENT` na V1.
