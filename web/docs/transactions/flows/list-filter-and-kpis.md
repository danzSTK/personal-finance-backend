---
area: transactions
type: flow
status: current
last_reviewed: 2026-12-24
related:
  - ../README.md
  - ../concepts/transaction-model-and-types.md
  - ./dashboard-pending-navigation.md
  - ../components/transaction-screen-components.md
  - ../reference/api-and-contracts.md
  - ../../categories/README.md
---

# Listagem, Filtros em URL, KPIs e Agrupamento por Dia

Descreve o funcionamento da tela principal `/transactions`, incluindo sincronização de filtros na URL (com suporte a categorias hierárquicas e `includeSubcategories`), KPIs por visão, agrupamento diário, exibição `Pai › Subcategoria` e consumo das intenções transitórias `?create=` e `?openTransaction=`.

## Atores, Pré-condições e Pontos de Entrada

- **Ator:** usuário autenticado com e-mail verificado.
- **Rota frontend:** `/transactions` (`PrivateRoute`, título `Danfy Finance | Transações`), envolvida em `AuthAppShell`.
- **Pontos de entrada:** menu principal, deep links do `DashboardPage`, deep links de `AccountCard` (`Receitas`, `Despesas`, `Ver transações`), atalhos de `MobileQuickActions` (`/transactions?view=...&create=INCOME|EXPENSE|TRANSFER|FISCAL_NOTE`), deep-link de `/fiscal-notes` (`/transactions?openTransaction=<id>`) e botão **"Ler NFC-e"** na barra de ações de `/transactions` (visões `ALL` e `EXPENSE`).

## Estado Sincronizado na URL (`transactionUrl.utils.ts`)

`parseTransactionUrlState`, `parseTransactionCreateIntent` e `parseTransactionOpenId` / `buildTransactionSearchParams` governam todos os parâmetros compartilháveis:

| Parâmetro | Valores / Padrão | Comportamento |
| --- | --- | --- |
| `period` | `YYYY-MM` (omitido se mês atual) | Define `dateFrom`/`dateTo` padrão do mês |
| `view` | `ALL \| EXPENSE \| INCOME \| TRANSFER \| ADJUSTMENT` (omitido se `ALL`) | Controla `type` enviado à API e formato dos KPIs |
| `page` / `limit` | `page: 1` (inteiro `1..10000`; acima de `API_MAX_PAGE = 10000` ou inválido volta à página `1`, e um patch com `page` acima do limite mantém a página atual), `limit: 10 \| 20 \| 50 \| 100` (padrão `20`) | Qualquer alteração de período, visão, filtro, limite ou busca reseta `page` para `1` |
| `q` | Texto livre, aparado e limitado a `120` caracteres (`TRANSACTION_SEARCH_MAX_LENGTH`, `normalizeSearch`; debounce `300ms`) | Enviado ao backend como `search` em `GET /transactions` (contém, sem diferenciar maiúsculas, apenas na descrição; combinado por `AND` com os demais filtros) e omitido quando em branco. Afeta `data`, `meta` e `summary`: lista, paginação e KPIs vêm da resposta, sem filtro local. Alterar ou limpar o texto volta para `page: 1`. Valores acima de `120` caracteres vindos de uma URL manual são cortados na leitura e os campos de busca (desktop e mobile) não aceitam mais que isso |
| `accountId` / `categoryId` | UUID opcional | Selecionável via `CategoryCombobox` pesquisável com indentação hierárquica (Categoria Pai + Subcategorias). `categoryId` é limpo automaticamente quando `view === 'TRANSFER'` ou `'ADJUSTMENT'` |
| `includeSubcategories` | `false` *(omitido quando `true` ou sem `categoryId`)* | Exposto no `TransactionFiltersSheet` como controle **`Incluir subcategorias`** (padrão `true`) **exclusivamente** quando `categoryId` corresponde a uma **Categoria Pai** (`parentId === null`). Persistido na URL e enviado em `GET /transactions` apenas como `includeSubcategories=false`. Ocultado e normalizado para `true` ao selecionar `"Todas as categorias"`, uma **Subcategoria** (`parentId !== null`), ao limpar filtros ou ao alternar para `TRANSFER`/`ADJUSTMENT` |
| `status` | `PENDING \| EFFECTIVE` | Filtra lançamentos pendentes ou efetivados |
| `dateFrom` / `dateTo` | `DateOnly` (`YYYY-MM-DD`) | Omitidos na URL quando coincidem com início/fim do mês selecionado; `compareDateOnly(dateFrom, dateTo) === 1` bloqueia aplicação no `TransactionFiltersSheet` |
| `create` *(transitório)* | `INCOME \| EXPENSE \| TRANSFER \| ADJUSTMENT \| FISCAL_NOTE` | Abre `TransactionFormSheet` (`INCOME`/`EXPENSE`/`TRANSFER`), `BalanceAdjustmentSheet` (`ADJUSTMENT`) ou `FiscalNoteReaderSheet` em modo `import` (`FISCAL_NOTE`), removendo `create` da URL com `replace: true` |
| `openTransaction` *(transitório)* | ID seguro (`/^[a-zA-Z0-9_-]{1,128}$/`, `parseTransactionOpenId`) | Busca `GET /transactions/:id` uma única vez (`TRANSACTION_QUERY_KEYS.detail(id)`) e, na resposta, faz **uma só** atualização de URL (`{ replace: true }`) que remove `openTransaction` (`clearTransactionOpenParam`) e, se o mês de `transaction.date` difere do período exibido, troca `period`, `dateFrom` e `dateTo` (e reseta `page` para `1`) preservando os demais filtros. O parâmetro some da URL no mesmo mês, em outro mês e em falha (a atualização funcional do `react-router` não é enfileirada, por isso nunca há duas). Abre `TransactionDetailsSheet`; em falha, exibe `showApiErrorToast(error, 'transactions.detail')` |

## Filtros Hierárquicos e Exibição de Subcategorias

- **Seletor pesquisável (`TransactionFiltersSheet` e `TransactionCategorySelect`):** usa `CategoryCombobox` (`@/features/categories`) baseado em `Popover + Command`, exibindo cada Categoria Pai clicável seguida de suas subcategorias ativas indentadas com guia visual e herança de cor/ícone. Suporta busca instantânea sem acento tanto pelo nome do Pai quanto da Subcategoria, desambiguando nomes repetidos sob pais diferentes.
- **Toggle condicional `Incluir subcategorias` (`TransactionFiltersSheet`):** exibido somente quando a categoria escolhida no rascunho é uma Categoria Pai (`parentId === null`). Marcado por padrão (`true`); ao desmarcar (`false`), restringe `GET /transactions` aos lançamentos diretos da Categoria Pai, persiste `includeSubcategories=false` na URL e conta como filtro avançado ativo.
- **Exibição `Pai › Subcategoria` (`TransactionsTable` e `TransactionDetailsSheet`):** `TransactionsPage` consulta `useCategories` (`EXPENSE` e `INCOME`) com **`includeArchived: true`** (`limit: 100`) para construir o índice hierárquico completo (`buildCategoryLookup`). Assim, lançamentos ligados a subcategorias — **inclusive subcategorias arquivadas** retornadas ao filtrar por Categoria Pai — exibem o rótulo completo **`Pai › Subcategoria`** (`formatCategoryHierarchyLabel`, com `title` completo e truncamento seguro) e cor/ícone efetivos (`resolveCategoryColorOption` / `resolveCategoryIconOption`). Para os seletores (`TransactionFormSheet`, `TransactionFiltersSheet` e `FiscalNoteReaderSheet`), a árvore é filtrada estritamente para nós ativos (`filterActiveCategoryTree`).

## KPIs (`TransactionsKpiGrid`) e Agrupamento (`TransactionsTable`)

- **Visão `ALL` (`summary.object === 'transaction_summary.overview'`):** 4 cards — `Saldo atual` (de `useAccountSummary()`), `Receitas` (`summary.income.totalCents`), `Despesas` (`summary.expense.totalCents`) e `Balanço mensal` (`summary.balance.expectedBalanceCents`), todos renderizados via `<MoneyValue scope="balance" />` (`@/shared/components/atoms/MoneyValue`). Falha em `useAccountSummary()` exibe alerta inline `accounts.summary`.
- **Visões `INCOME` / `EXPENSE` / `TRANSFER` (`summary.object === 'transaction_summary.type'`):** 3 cards — pendentes (`pendingCents`), efetivadas (`effectiveCents`) e total (`totalCents`), também renderizados via `<MoneyValue scope="balance" />`.
- **Layout responsivo de KPIs:** trilha horizontal com snap (`KpiScrollTrack`) e controles `<`/`>` com fade até o breakpoint de grade desktop (`xl` para 4 colunas, `md` para 3 colunas).
- **Agrupamento por dia e total líquido diário:** `groupTransactionsByDate` agrupa por `DateOnly` (`dd/MM/yyyy`) preservando a ordem da API (`date:desc`) e calcula o total líquido do dia via `getTransactionDayTotal` (`INCOME`/`INCREASE` somam, `EXPENSE`/`DECREASE` subtraem; dias exclusivamente com `TRANSFER` somam o volume transferido em tom neutro). Renderiza `<Table>` com `TransactionDayDivider` em `md+` (`align="between"`, com data à esquerda e total à direita) e cards `TransactionMobileItem` precedidos por `TransactionDayDivider` em `< md` (`align="center"`, centralizado com a data e o total separados por `·`). O total diário do divisor usa `<MoneyValue scope="balance" />`, enquanto cada lançamento em `TransactionRow` e `TransactionMobileItem` renderiza o valor via `<MoneyValue scope="detail" />`. Linhas/cards com `hasFiscalNote === true` exibem `FiscalNoteBadge` sem consultas adicionais; linhas `EXPENSE` sem nota oferecem *"Vincular NFC-e"* no menu `...`. Clicar em uma linha/card abre `TransactionDetailsSheet`.

## Estados de Interface e Recuperação

| Estado | Comportamento observado | Recuperação |
| --- | --- | --- |
| Loading | `TransactionsSkeleton` apenas na primeira carga | Aguarda `GET /transactions` |
| Nova busca | `useTransactions(params, { keepPreviousOnSearch: true })` mantém a resposta anterior esmaecida (`aria-busy`) com o aviso *"Atualizando transações..."* **somente** quando a única diferença para a query anterior é `search` (e `page`); o campo de busca não é remontado e mantém o foco, inclusive no cabeçalho mobile | Aguarda a nova resposta |
| Mudança de período, visão ou outro filtro | Sem dados anteriores: `TransactionsSkeleton`, para não mostrar linhas e KPIs de outro período ou formato de `summary` | Aguarda a nova resposta |
| Empty | `TransactionsEmptyState` com copy contextual, ação de limpar filtros (inclui a busca) e/ou `TransactionCreateButton` | Limpar filtros ou criar lançamento |
| Error | `TransactionsErrorState` (`ApiErrorAlert` `transactions.list`) abaixo do cabeçalho de busca mobile, que continua montado | Botão `Tentar novamente` (`refetch`) |

## Consumo de Backend

| Operação | Autenticação | Contrato relevante | Efeito / Cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `GET /transactions` | Cookie HttpOnly | `page`, `limit`, `sort`, `dateFrom?`, `dateTo?`, `type?`, `status?`, `accountId?`, `categoryId?`, `includeSubcategories?` (`false` quando desativado na Pai; omitido para default `true`), `search?` (texto aparado de até `120` caracteres; omitido quando em branco) | `['transactions', 'list', params]` (`staleTime: 30s`, `retry < 2`) | `TransactionsErrorState` (`ApiErrorAlert` + retry) | `../docs/integrations/transactions/list-transactions.md` |
| `GET /accounts` + `GET /accounts/summary` *(cross-feature)* | Cookie HttpOnly | Contas ativas + saldo atual para KPI `Saldo atual` | `['accounts', ...]` (`staleTime: 30s`) | Alerta inline `accounts.summary` quando `view === 'ALL'` | `../docs/integrations/accounts/list-accounts.md` |
| `GET /categories` *(cross-feature via `@/features/categories`)* | Cookie HttpOnly | 2 chamadas em árvore (`EXPENSE` e `INCOME`, `limit: 100`, `includeArchived: true`) para lookup completo de exibição (`Pai › Subcategoria`, inclusive arquivadas); filtrado para ativas nos seletores | `['categories', params]` (`staleTime: 30s`) | Seletores usam árvore ativa disponível | `../docs/integrations/categories/list-categories.md` |
