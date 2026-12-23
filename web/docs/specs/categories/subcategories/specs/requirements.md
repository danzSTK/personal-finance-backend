---
area: categories
feature: subcategories
type: spec-requirements
status: current
last_reviewed: 2026-12-04
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../categories/README.md
  - ../../../../transactions/README.md
  - ../../../../fiscal-notes/README.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../architecture/api-error-handling.md
---

# Requirements — Subcategorias em 2 Níveis e Consumo Hierárquico

## Objetivo

Entregar no frontend da Danfy Finance o suporte completo a **Subcategorias em 2 Níveis (`Categoria Pai -> N Subcategorias`)** no módulo `categories` (`/categories`) e adaptar todos os módulos consumidores (`transactions` e `fiscal-notes` via `FiscalNotesRoutePage`) para operar sobre a nova resposta hierárquica de `GET /categories`, incluindo:

1. Gerenciamento visual hierárquico em `/categories` (listagem em árvore expansível no desktop e cards com bloco colapsável no mobile, criação direta de subcategorias sob um pai, herança visual opcional de cor/ícone, reorganização via formulário/menu e proteção explícita de ciclo de vida sem cascata).
2. Evolução dos seletores de categoria em todo o app para **Combobox pesquisável com `Command` (`cmdk`) e indentação hierárquica** (`Categoria Pai` + subcategorias indentadas com herança visual).
3. Exibição clara de subcategorias nas transações (tabela e detalhes) e exposição do filtro **`Incluir subcategorias`** (`includeSubcategories=true|false`) em `/transactions` quando o usuário filtrar por uma Categoria Pai.
4. Consolidação da API pública de `categories` (`src/features/categories/index.ts`, resolvendo `DT-03`) e correção de gaps diretamente relacionados (`DT-05`: invalidação de `transactions` no merge e query lazy de candidatas de merge).

## Fontes de Contexto

- Backend Issue `#158` e PR `#160` (`danzSTK/personal-finance-backend`, branch `feature/sub-categorias-n1`)
- Notion: `Subcategorias — Danfy` (Decisões 1 a 18)
- `personal-finance-backend:docs/categories/decisions/subcategories.md`
- `personal-finance-backend:docs/integrations/categories/list-categories.md`
- `personal-finance-backend:docs/integrations/categories/get-category.md`
- `personal-finance-backend:docs/integrations/categories/create-category.md`
- `personal-finance-backend:docs/integrations/categories/update-category.md`
- `personal-finance-backend:docs/integrations/categories/archive-category.md`
- `personal-finance-backend:docs/integrations/categories/unarchive-category.md`
- `personal-finance-backend:docs/integrations/categories/delete-category.md`
- `personal-finance-backend:docs/integrations/categories/delete-category-with-merge.md`
- `personal-finance-backend:docs/integrations/transactions/list-transactions.md`
- `docs/categories/README.md`, `src/features/categories/AGENTS.md`
- `docs/transactions/README.md`, `src/features/transactions/AGENTS.md`
- `docs/fiscal-notes/README.md`, `src/features/fiscal-notes/AGENTS.md`
- `docs/architecture/module-boundaries.md`, `docs/architecture/api-error-handling.md`
- `docs/design-system/danfy-finance-design-system.md`, `docs/design-system/material-3-reference.md`

## Escopo (`In Scope`)

### Módulo `categories` (`/categories`)

- Atualizar tipos e contratos de `GET /categories`, `GET /categories/:id`, `POST /categories` e `PATCH /categories/:id` para suportar `parentId: string | null`, `object: 'category.tree_item' | 'category.item'` e `children: Category[]`.
- Renderizar a listagem em árvore de 2 níveis em `/categories`:
  - **Desktop (`md:`):** tree-table expansível com controle de expandir/recolher por Categoria Pai, indicador de quantidade de subcategorias, botão discreto `+ Subcategoria` acessível na linha/área expandida da Pai e linhas filhas indentadas com guia vertical e herança visual.
  - **Mobile (`< md`):** card único por Categoria Pai (sem cards aninhados) com seção `Collapsible` interna para subcategorias, botão discreto `+ Subcategoria` e ações por subcategoria.
- Suportar corretamente a visão **Arquivadas**, exibindo raízes arquivadas e também raízes ativas que possuam subcategorias arquivadas (permitindo restaurar ou excluir subcategorias arquivadas mesmo quando o Pai permanece ativo).
- Auto-expandir categorias pai quando houver busca ativa (`search`) ou quando uma raiz ativa estiver sendo exibida na visão `Arquivadas` apenas para hospedar filhas arquivadas, além de expandir o Pai logo após criar uma subcategoria sob ele.
- Evoluir `CategoryFormSheet` para:
  - criar Categoria Principal (`parentId: null`) ou Subcategoria (`parentId: '<uuid>'`);
  - selecionar/alterar a Categoria Pai via Combobox pesquisável (`Command`) com opção explícita `"Nenhuma (Categoria principal)"`;
  - suportar **herança visual** (`colorToken: null` e `iconKey: null`) como padrão na criação de subcategoria, permitindo personalizar cor e/ou ícone individualmente ou retornar para `"Herdar da categoria pai"`;
  - herdar `includeInReports` do Pai como valor inicial ao criar subcategoria (mantendo editável individualmente);
  - permitir mover subcategoria para outro Pai ativo do mesmo `type`, promover subcategoria para Categoria Principal (`parentId: null`) e rebaixar Categoria Principal sem filhas para subcategoria de outra raiz ativa do mesmo `type`;
  - bloquear/orientar quando a categoria em edição for uma raiz com subcategorias vinculadas (não pode virar subcategoria).
- Adicionar atalhos de reorganização rápida no menu `⋮` (`CategoryActionsMenu`):
  - Em Categoria Pai ativa gerenciável: **`Nova subcategoria`**;
  - Em Subcategoria ativa gerenciável: **`Mover / Organizar`** (abre edição/reorganização) e **`Tornar principal`** (promove via `PATCH /categories/:id` com `{ parentId: null }` ou via confirmação/ação direta com feedback claro).
- Adequar fluxos de **arquivamento**, **restauração**, **exclusão simples** e **exclusão com merge** (`CategoryDeleteDialogs`):
  - Prevenir/orientar ações bloqueadas por hierarquia (arquivar Pai com filhas ativas, excluir Pai com filhas ativas/arquivadas, restaurar subcategoria com Pai arquivado);
  - No `delete-with-merge`, listar todas as categorias ativas gerenciáveis do mesmo `type` (**raízes e subcategorias**, incluindo o próprio Pai quando a origem for subcategoria) usando lista pesquisável `Command` com indentação hierárquica;
  - Condicionar a query de destinos de merge ao estado aberto (`enabled: isMergeOpen`) e invalidar também `['transactions']` ao concluir `delete-with-merge` (`DT-05`).
- Criar API pública em `src/features/categories/index.ts` (`DT-03`) exportando tipos, hooks de leitura, utilitários de árvore/herança visual e o seletor hierárquico reutilizável.

### Módulo `shared/errors`

- Registrar os 6 novos códigos estáveis do backend em `src/shared/errors/apiErrorCodes.ts` e mapear copy acionável em português em `src/shared/errors/resolveApiError.ts`:
  - `CATEGORY_PARENT_NOT_FOUND`
  - `CATEGORY_PARENT_ARCHIVED`
  - `CATEGORY_PARENT_TYPE_MISMATCH`
  - `CATEGORY_HIERARCHY_DEPTH_EXCEEDED`
  - `CATEGORY_HAS_ACTIVE_SUBCATEGORIES`
  - `CATEGORY_HAS_SUBCATEGORIES`

### Consumidores Cross-Feature (`transactions` e `fiscal-notes` via `FiscalNotesRoutePage`)

- Adaptar [`TransactionCategorySelect`](file:///home/daniel/orca/workspaces/personal-finance-frontend/Subcategorias-de-transações/src/features/transactions/components/molecules/TransactionCategorySelect.tsx) para **Combobox pesquisável (`Popover + Command`)** com agrupamento e indentação hierárquica (Categoria Pai clicável + subcategorias indentadas com herança visual), mantendo compatibilidade de props para `TransactionFormSheet` e `FiscalNotesRoutePage` (`FiscalNoteReaderSheet`).
- Adaptar [`TransactionFiltersSheet`](file:///home/daniel/orca/workspaces/personal-finance-frontend/Subcategorias-de-transações/src/features/transactions/components/organisms/TransactionFiltersSheet.tsx) para:
  - usar o Combobox pesquisável com indentação hierárquica e opção `"Todas as categorias"`;
  - exibir o controle **`Incluir subcategorias`** (`includeSubcategories`, padrão `true`) exclusivamente quando o usuário selecionar uma **Categoria Pai** (`parentId === null`);
  - ocultar e normalizar `includeSubcategories` para `true` quando selecionar `"Todas as categorias"` ou uma **subcategoria** (`parentId !== null`).
- Persistir `includeSubcategories=false` na URL de `/transactions` via `transactionUrl.utils.ts` (omitindo o parâmetro quando `true` ou sem `categoryId`) e repassar `includeSubcategories` para `GET /transactions` (`useTransactions`).
- Exibir o contexto hierárquico nas transações (`TransactionsTable` desktop/mobile e `TransactionDetailsSheet`) no formato **`Pai › Subcategoria`** (com cor e ícone herdados do Pai quando `null`), inclusive para transações ligadas a subcategorias arquivadas.
- Atualizar `TransactionsPage` e `FiscalNotesRoutePage` para achatar/indexar a árvore de categorias (`roots + children`) ao construir `fiscalNoteCategories` (`FiscalNoteCategoryOption[]`) e as listas de lookup/seleção, preservando a fronteira acíclica estrita de `fiscal-notes`.

### Qualidade e Documentação Viva

- Criar/atualizar testes automatizados (Vitest + Testing Library) cobrindo `categories`, `shared/errors`, `transactions` e `FiscalNotesRoutePage`.
- Sincronizar documentação viva em `docs/categories/`, `docs/transactions/`, `docs/architecture/module-boundaries.md` e `AGENTS.md` locais.

## Fora de Escopo (`Out of Scope`)

- **Drag & Drop** (arrastar e soltar categorias/subcategorias para reorganizar hierarquia) — decisão explícita de produto; reorganização ocorre via formulário contextual e menu de ações.
- Hierarquia com mais de 2 níveis (subcategoria de subcategoria / netas).
- Aba dedicada para categorias do tipo `INVESTMENT` em `/categories` (mantemos `Despesas` e `Receitas`).
- Arquivamento, restauração ou exclusão/merge em cascata de Categoria Pai com subcategorias.
- Reordenação visual dedicada de `sortOrder` (o campo numérico `sortOrder` continua editável no `CategoryFormSheet`).
- Orçamentos por categoria/subcategoria (Etapa 2) ou rateio de itens de NFC-e por subcategoria (Etapa 3).
- Alterações no backend ou em categorias default de onboarding.

---

## Regras de Negócio e Invariantes

### REQ-001 — Hierarquia Fixa em 2 Níveis e Elegibilidade

- THE SYSTEM SHALL modelar categorias com `parentId: string | null` e profundidade máxima de 2 níveis (`Categoria Pai` com `parentId === null` e `Subcategoria` com `parentId !== null`).
- WHEN uma categoria for sistêmica (`isSystem === true`), técnica (`TRANSFER` ou `ADJUSTMENT`) ou arquivada (`isArchived === true`),
  THE SYSTEM SHALL impedir que ela seja oferecida como Categoria Pai para criação ou movimentação de subcategorias.
- WHEN uma categoria for subcategoria (`parentId !== null`),
  THE SYSTEM SHALL impedir que ela seja oferecida como Categoria Pai de outra categoria e SHALL omitir a ação `Nova subcategoria` em seu menu/linha.
- THE SYSTEM SHALL manter `type` imutável em edição e garantir que uma subcategoria possua sempre o mesmo `type` da sua Categoria Pai.
- THE SYSTEM SHALL nunca enviar `userId` ou `name` canônico em payloads de criação/edição.

### REQ-002 — Herança Visual (`colorToken` e `iconKey`)

- WHEN uma subcategoria possuir `colorToken === null`,
  THE SYSTEM SHALL renderizar a cor efetiva da sua Categoria Pai (com fallback para o default do tipo apenas se o Pai também não tiver cor resolvida).
- WHEN uma subcategoria possuir `iconKey === null`,
  THE SYSTEM SHALL renderizar o ícone efetivo da sua Categoria Pai (com fallback para o default do tipo apenas se o Pai também não tiver ícone resolvido).
- WHEN uma subcategoria possuir `colorToken` e/ou `iconKey` preenchidos,
  THE SYSTEM SHALL renderizar o valor próprio sobrescrevendo o visual da Categoria Pai.
- WHEN o usuário alterar a cor ou o ícone de uma Categoria Pai,
  THE SYSTEM SHALL refletir automaticamente a nova aparência em todas as subcategorias que herdam cor (`colorToken === null`) e/ou ícone (`iconKey === null`) após invalidação da query.

### REQ-003 — Listagem Hierárquica, Busca, Paginação e Visão de Arquivadas em `/categories`

- WHEN `/categories` carregar `GET /categories`,
  THE SYSTEM SHALL renderizar cada Categoria Pai da página atual (`data[]`) mantendo a paginação (`page`, `limit`, `meta.total`) orientada exclusivamente às categorias raiz.
- WHEN a página `/categories` carregar sem busca ativa na visão `Ativas`,
  THE SYSTEM SHALL iniciar as categorias pai **recolhidas por padrão**, exibindo o controle de expandir/recolher e um indicador textual/pill com a quantidade de subcategorias (ex.: `1 subcategoria`, `3 subcategorias`) quando `children.length > 0`.
- WHEN o usuário expandir uma Categoria Pai,
  THE SYSTEM SHALL exibir suas subcategorias na ordem retornada pela API (`sortOrder ASC, displayName ASC, createdAt ASC, id ASC`) com hierarquia visual clara (indentação + guia vertical no desktop; bloco interno colapsável sem card aninhado no mobile) e um botão discreto **`+ Subcategoria`** para criação rápida sob aquele Pai.
- WHEN o usuário informar um termo em `search` que retornar resultados,
  THE SYSTEM SHALL auto-expandir as categorias pai que possuírem `children.length > 0` na resposta para expor imediatamente as subcategorias correspondentes.
- WHEN o usuário criar com sucesso uma subcategoria sob uma Categoria Pai,
  THE SYSTEM SHALL manter/expandir essa Categoria Pai na listagem para confirmar visualmente o item recém-criado.
- WHEN o usuário alternar para a visão `Arquivadas` (`includeArchived: true`),
  THE SYSTEM SHALL exibir:
  1. Categorias pai arquivadas (`root.isArchived === true`), com suas subcategorias arquivadas em `children`; e
  2. Categorias pai ativas (`root.isArchived === false`) que possuam ao menos uma subcategoria arquivada (`child.isArchived === true`), listando sob elas apenas suas subcategorias arquivadas e sinalizando claramente o status `Ativa` da raiz (auto-expandida para acesso direto às filhas arquivadas).
- IF uma Categoria Pai estiver ativa apenas como contexto na visão `Arquivadas`,
  THEN THE SYSTEM SHALL manter suas ações coerentes com uma categoria ativa (ou sem ação de restaurar) enquanto as subcategorias arquivadas abaixo exibem **`Restaurar`** e **`Excluir`**.

### REQ-004 — Criação e Edição de Categorias e Subcategorias (`CategoryFormSheet`)

- WHEN o usuário abrir criação a partir do botão principal `Nova categoria` ou deep link `?create=EXPENSE|INCOME`,
  THE SYSTEM SHALL abrir `CategoryFormSheet` com `parentId = null` (Categoria principal), cor e ícone preenchidos com o default do tipo e `includeInReports = true`.
- WHEN o usuário abrir criação a partir da ação **`Nova subcategoria`** / **`+ Subcategoria`** de uma Categoria Pai,
  THE SYSTEM SHALL abrir `CategoryFormSheet` com:
  - `parentId` pré-selecionado para essa Categoria Pai;
  - `includeInReports` inicializado com o valor atual de `parent.includeInReports`;
  - cor e ícone inicializados no modo **`Herdar da categoria pai`** (`null`), exibindo prévia visual da cor/ícone efetivos herdados do Pai.
- WHEN o usuário alterar o campo **`Categoria pai`** no formulário durante a criação:
  - IF selecionar uma Categoria Pai (saindo de `null` para um Pai) e o usuário ainda não tiver tocado manualmente em cor, ícone ou `includeInReports`,
    THEN THE SYSTEM SHALL alternar cor/ícone para herança (`null`) e alinhar `includeInReports` ao valor do novo Pai;
  - IF voltar para `"Nenhuma (Categoria principal)"`,
    THEN THE SYSTEM SHALL restaurar defaults explícitos de cor e ícone para o tipo caso estejam em modo herdado (`null`).
- WHEN o usuário criar uma subcategoria (`parentId !== null`),
  THE SYSTEM SHALL enviar `POST /categories` com `parentId`, `displayName`, `type` (do contexto atual), `description`, `colorToken` (`null` quando herdando), `iconKey` (`null` quando herdando), `includeInReports` e `sortOrder`.
- WHEN o usuário editar uma categoria ativa:
  - THE SYSTEM SHALL manter `type` imutável;
  - IF a categoria for uma **subcategoria** (`parentId !== null`),
    THEN THE SYSTEM SHALL permitir trocar o `parentId` para outra Categoria Pai ativa do mesmo `type` ou promover para `"Nenhuma (Categoria principal)"` (`parentId: null`), além de permitir alternar cor/ícone entre valor próprio e `"Herdar da categoria pai"` (`null`);
  - IF a categoria for uma **Categoria Principal sem subcategorias conhecidas**,
    THEN THE SYSTEM SHALL permitir selecionar uma Categoria Pai ativa diferente dela (rebaixamento), delegando ao backend a validação final caso existam subcategorias arquivadas ocultas (`409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED`);
  - IF a categoria for uma **Categoria Principal com subcategorias vinculadas**,
    THEN THE SYSTEM SHALL desabilitar o campo `Categoria pai` e exibir explicação clara de que categorias com subcategorias não podem se tornar subcategorias.
- WHEN o usuário acionar **`Tornar principal`** no menu `⋮` de uma subcategoria ativa,
  THE SYSTEM SHALL enviar `PATCH /categories/:id` com `{ parentId: null }`, invalidar o cache de categorias e exibir feedback de sucesso (ou `showApiErrorToast` em erro, ex.: `CATEGORY_NAME_ALREADY_EXISTS` se já existir raiz ativa com o mesmo nome).

### REQ-005 — Ciclo de Vida Explícito Sem Cascata (Arquivar, Restaurar, Excluir e Merge)

- WHEN o usuário tentar arquivar uma Categoria Pai que possui ao menos uma subcategoria ativa visível,
  THE SYSTEM SHALL desabilitar/sinalizar a ação preventivamente com orientação clara (*"Arquive ou mova as subcategorias ativas antes de arquivar esta categoria."*) e, se disparada ainda assim (ex.: estado desatualizado/concorrente), tratar `409 CATEGORY_HAS_ACTIVE_SUBCATEGORIES` com feedback acionável via `showApiErrorToast`.
- WHEN todas as subcategorias de uma Categoria Pai já estiverem arquivadas (ou não houver subcategorias),
  THE SYSTEM SHALL permitir arquivar a Categoria Pai normalmente.
- WHEN uma subcategoria arquivada tiver sua Categoria Pai também arquivada,
  THE SYSTEM SHALL sinalizar preventivamente que a restauração exige restaurar a Categoria Pai primeiro e, em caso de erro `409 CATEGORY_PARENT_ARCHIVED`, exibir feedback acionável via `showApiErrorToast`.
- WHEN o usuário tentar excluir uma Categoria Pai que possui subcategorias (ativas ou arquivadas):
  - IF houver subcategorias visíveis na árvore atual,
    THE SYSTEM SHALL explicar no `AlertDialog` de exclusão (ou impedir o envio) que é necessário mover ou excluir as subcategorias primeiro;
  - IF o backend retornar `409 CATEGORY_HAS_SUBCATEGORIES` em `DELETE /categories/:id` ou `POST /categories/:id/delete-with-merge`,
    THE SYSTEM SHALL manter o dialog aberto exibindo `ApiErrorAlert` com instrução clara e **não** transicionar para o fluxo de merge.
- WHEN `DELETE /categories/:id` retornar `409 CATEGORY_HAS_TRANSACTIONS`,
  THE SYSTEM SHALL transicionar para o `Dialog` de **Excluir com merge**, carregando as categorias destino elegíveis somente quando o dialog de merge estiver aberto (`enabled: isMergeOpen`).
- WHEN o `Dialog` de merge listar destinos elegíveis para uma categoria origem,
  THE SYSTEM SHALL exibir todas as categorias ativas e gerenciáveis do mesmo `type` — tanto **Categorias Pai** quanto **Subcategorias** (excluindo apenas a própria categoria origem e permitindo escolher o **próprio Pai** quando a origem for subcategoria) — em uma lista `Command` pesquisável e indentada hierarquicamente.
- WHEN `POST /categories/:id/delete-with-merge` concluir com sucesso,
  THE SYSTEM SHALL invalidar tanto `['categories']` quanto `['transactions']` (`DT-05`).

### REQ-006 — Seletores Pesquisáveis (`Command`) e Exibição em Transações e NFC-e

- WHEN o usuário abrir o seletor de categoria em **Nova/Editar Transação** (`TransactionFormSheet`), **Filtros de Transações** (`TransactionFiltersSheet`) ou **Importação de NFC-e** (`FiscalNoteReaderSheet` via `FiscalNotesRoutePage` e `TransactionsPage`),
  THE SYSTEM SHALL renderizar um **Combobox pesquisável** (`Popover + Command`) exibindo:
  - cada **Categoria Pai** ativa elegível como opção selecionável;
  - suas **Subcategorias** ativas logo abaixo com indentação visual clara, guia/conector sutil e herança visual de cor e ícone;
  - busca instantânea que encontra tanto pelo nome/slug da Categoria Pai (exibindo a Pai e suas filhas) quanto pelo nome/slug da Subcategoria (mantendo o contexto da Pai).
- WHEN o usuário estiver em `FiscalNoteReaderSheet` (importação de NFC-e) e selecionar uma **subcategoria** de despesa,
  THE SYSTEM SHALL aceitar o `categoryId` da subcategoria na validação local (`fiscalNoteCategories`) e enviá-lo normalmente na importação.
- WHEN uma transação em `TransactionsTable` (desktop ou mobile) ou `TransactionDetailsSheet` apontar para uma **subcategoria**,
  THE SYSTEM SHALL exibir o contexto completo **`<Pai> › <Subcategoria>`** (com truncamento seguro e `title` completo) e a cor/ícone efetivos (aplicando herança do Pai quando `null`), mesmo quando a subcategoria estiver arquivada.
- WHEN uma transação apontar diretamente para uma **Categoria Pai**,
  THE SYSTEM SHALL exibir apenas `<Categoria Pai>` com sua cor e ícone usuais.

### REQ-007 — Filtro Hierárquico de Transações (`includeSubcategories`)

- WHEN o usuário selecionar uma **Categoria Pai** (`parentId === null`) no `TransactionFiltersSheet`,
  THE SYSTEM SHALL exibir o controle booleano **`Incluir subcategorias`** marcado por padrão (`true`), com texto explicativo conciso (*"Inclui lançamentos desta categoria e de todas as subcategorias dela."*).
- WHEN o usuário selecionar `"Todas as categorias"` ou uma **Subcategoria** (`parentId !== null`) no `TransactionFiltersSheet`,
  THE SYSTEM SHALL ocultar o controle **`Incluir subcategorias`** e normalizar `includeSubcategories` para `true` ao aplicar os filtros.
- WHEN o usuário aplicar filtros com uma Categoria Pai e `includeSubcategories === false`,
  THE SYSTEM SHALL:
  - persistir `includeSubcategories=false` na query string de `/transactions`;
  - enviar `includeSubcategories: false` na consulta `GET /transactions` (`useTransactions`);
  - refletir o filtro ativo no indicador de filtros avançados e na limpeza de filtros (`Limpar filtros` restaura para `true` e remove o parâmetro da URL).
- WHEN o usuário acessar `/transactions?categoryId=<pai>&includeSubcategories=false` via URL direta / reload,
  THE SYSTEM SHALL restaurar `includeSubcategories: false` no estado da página e no `TransactionFiltersSheet`.
- WHEN `categoryId` não estiver presente na URL ou a visão mudar para `TRANSFER` / `ADJUSTMENT`,
  THE SYSTEM SHALL ignorar e limpar `includeSubcategories` da URL e da requisição `GET /transactions`.

### REQ-008 — Estados de Interface, Erros, Acessibilidade e Responsividade

- **Loading:** manter `CategoriesSkeleton` estável em `/categories`, indicador de carregamento discreto nos comboboxes enquanto a lista de categorias carrega e estados `disabled` nos botões durante mutações.
- **Empty:**
  - Em `/categories`, manter os estados vazios contextuais (sem categorias, busca sem resultados, sem arquivadas);
  - No `Command` dos comboboxes, exibir `CommandEmpty` claro (*"Nenhuma categoria encontrada."*).
- **Error & Recovery:**
  - Todos os 6 novos códigos de erro devem apresentar título e descrição acionáveis em português, sem expor `message` bruto ou código técnico do backend;
  - Formulário (`CategoryFormSheet`) e dialogs de exclusão/merge (`CategoryDeleteDialogs`) preservam dados digitados e exibem `ApiErrorAlert` inline (+ `applyApiFieldErrors` para `VALIDATION_ERROR`);
  - Ações rápidas de linha (`Arquivar`, `Restaurar`, `Tornar principal`) usam `showApiErrorToast` em falha.
- **Acessibilidade (WCAG 2.2):**
  - Todo fluxo de árvore (expandir/recolher com `aria-expanded` e `aria-controls`), criação de subcategoria, movimentação/promoção, busca em `Command` (setas ↑/↓, Enter, Esc) e toggle `Incluir subcategorias` deve ser 100% operável por teclado com foco visível;
  - Nunca depender apenas de cor para diferenciar nível hierárquico, tipo financeiro ou status (combinar recuo, guia visual, rótulos/badges e ícones).
- **Responsividade mobile-first:**
  - Sem overflow horizontal em `360px`+;
  - Sem cards aninhados no mobile;
  - Touch targets mínimos adequados (`>= 40–44px` em controles principais e toggles).

---

## Casos de Borda

1. **Nomes repetidos sob pais diferentes:** `Alimentação > Outros` e `Transporte > Outros` coexistem; busca no `Command` e exibição na tabela de transações (`Alimentação › Outros` vs `Transporte › Outros`) devem desambiguar sem colisão de `value` no `cmdk` (usar `id` ou composto único no `value` do `CommandItem`).
2. **Categoria pai ativa com subcategorias arquivadas na visão `Arquivadas`:** a raiz aparece expandida apenas com suas filhas arquivadas; ao restaurar a última filha arquivada daquela raiz, a raiz sai automaticamente da visão `Arquivadas` após invalidação da query.
3. **Categoria pai com subcategoria arquivada na visão `Ativas` ao tentar rebaixar ou excluir:** a raiz aparece com `children: []` na lista ativa, mas o backend responde `409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED` (ao rebaixar) ou `409 CATEGORY_HAS_SUBCATEGORIES` (ao excluir); a UI exibe mensagem clara mencionando que pode haver subcategorias arquivadas.
4. **Transação vinculada a subcategoria arquivada:** ao filtrar `GET /transactions?categoryId=<pai>` (`includeSubcategories=true`), o backend inclui transações de subcategorias arquivadas; o lookup em `TransactionsPage` deve encontrar a subcategoria arquivada e seu Pai para exibir `Pai › Subcategoria` e o visual herdado corretamente.
5. **Troca de aba `EXPENSE` ↔ `INCOME` em `/categories`:** limpa estado de expansão/busca conforme necessário ou mantém mapa de IDs expandidos sem conflito; `CategoryFormSheet` só oferece Categorias Pai do mesmo `type`.
6. **Deep link `/transactions?categoryId=<subcategoria>&includeSubcategories=false`:** se o usuário abrir uma URL manual com `includeSubcategories=false` apontando para uma subcategoria, o backend trata normalmente (retorna só a subcategoria) e ao abrir `TransactionFiltersSheet` o toggle fica oculto por não se tratar de Categoria Pai.
7. **Sem categorias pai ativas do mesmo tipo ao criar/editar:** o seletor de Categoria Pai continua funcionando apenas com `"Nenhuma (Categoria principal)"`.
8. **Fallback de metadados:** falha em `GET /categories/metadata` continua não bloqueando `CategoryFormSheet`, nem a resolução da herança visual.

---

## Critérios de Aceite Testáveis

1. **Árvore em `/categories`:** listar raízes com `children[]`, expandir/recolher por teclado e mouse, auto-expandir em `search` e exibir corretamente raízes ativas com filhas arquivadas na visão `Arquivadas`.
2. **Criação e herança visual:** criar subcategoria via `+ Subcategoria` ou menu `⋮` envia `parentId`, herda `includeInReports` do pai por padrão, envia `colorToken: null` e `iconKey: null` no modo herdado, e renderiza cor/ícone do pai na listagem e seletores; sobrescrever cor ou ícone envia os tokens escolhidos.
3. **Reorganização sem DnD:** editar subcategoria permite trocar de Pai e promover para principal (`parentId: null`); ação rápida `Tornar principal` envia `{ parentId: null }`; editar raiz sem filhas permite rebaixar; editar raiz com filhas bloqueia seleção de pai com explicação.
4. **Bloqueios de lifecycle e merge:** erros `CATEGORY_HAS_ACTIVE_SUBCATEGORIES`, `CATEGORY_HAS_SUBCATEGORIES`, `CATEGORY_PARENT_ARCHIVED`, `CATEGORY_HIERARCHY_DEPTH_EXCEEDED`, `CATEGORY_PARENT_NOT_FOUND` e `CATEGORY_PARENT_TYPE_MISMATCH` exibem copy acionável; `delete-with-merge` aceita subcategorias e o próprio Pai como destino (em lista pesquisável indentada) e invalida `['categories']` e `['transactions']`.
5. **Combobox pesquisável com indentação:** `TransactionFormSheet`, `TransactionFiltersSheet` e `FiscalNotesRoutePage` (`FiscalNoteReaderSheet`) permitem pesquisar e selecionar tanto Categorias Pai quanto Subcategorias indentadas, desambiguando nomes iguais sob pais diferentes.
6. **Filtro hierárquico e exibição em `/transactions`:** filtrar por Categoria Pai exibe o toggle `Incluir subcategorias` (default `true`), persistindo `includeSubcategories=false` na URL e enviando-o em `GET /transactions`; tabela e detalhes exibem `Pai › Subcategoria` com herança visual (inclusive para subcategorias arquivadas).
7. **Qualidade:** `npm run lint`, `npm test` e `npm run build` passam sem erros nem warnings.
