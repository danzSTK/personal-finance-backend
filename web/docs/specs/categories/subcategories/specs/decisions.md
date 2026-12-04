---
area: categories
feature: subcategories
type: spec-decisions
status: current
last_reviewed: 2026-12-04
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
  - ../../../../architecture/module-boundaries.md
---

# Decisions — Subcategorias em 2 Níveis e Consumo Hierárquico

Registro de decisões arquiteturais e de UX tomadas durante o planejamento e a especificação da feature de subcategorias no frontend.

---

## DEC-001 — Não incluir Drag & Drop nesta entrega (reorganização via formulário e menu de ações)

Status: accepted

Problem:
Reorganizar subcategorias (trocar de pai, promover para principal ou rebaixar raiz sem filhas) poderia usar drag-and-drop na tabela desktop, mas o projeto não possui biblioteca de DnD instalada, a lista de `/categories` é paginada por raízes (impedindo soltar em pais de outras páginas), touch mobile conflita com scroll e WCAG 2.2 exige caminho completo sem mouse.

Decision:
Não implementar Drag & Drop nesta entrega. Toda reorganização de hierarquia será feita pelos caminhos canônicos, acessíveis e cross-page:
1. Campo pesquisável **Categoria pai** no `CategoryFormSheet` (criar sob pai, mover para outro pai, promover para principal, rebaixar raiz sem filhas);
2. Ações contextuais no menu `⋮` (`Nova subcategoria`, `Mover / Organizar` e `Tornar principal`).

Consequences:
Entrega mais enxuta, 100% operável por teclado e mobile, sem dependência nova em `package.json` e sem a limitação de destino apenas na página atual. Um acelerador DnD desktop pode ser avaliado em entrega futura sobre os mesmos endpoints.

---

## DEC-002 — Evoluir seletores de categoria para Combobox pesquisável (`Popover + Command`) com indentação hierárquica

Status: accepted

Problem:
Com subcategorias, o número de categorias selecionáveis cresce rapidamente e nomes podem se repetir sob pais diferentes (ex.: `Alimentação > Outros` e `Transporte > Outros`). O `<Select>` nativo/Radix sem busca degrada a escaneabilidade e dificulta encontrar a subcategoria correta.

Decision:
Adotar um componente reutilizável baseado nos primitivos já instalados `Popover` + `Command` (`cmdk`) — e reutilizar o miolo `CategoryHierarchyCommand` diretamente inline no `Dialog` de delete-with-merge (evitando sobreposição de popover em cima de dialog).
- Cada Categoria Pai aparece como item clicável seguido de suas subcategorias indentadas com guia visual e herança de cor/ícone;
- Cada `CommandItem` usa identificador único no `value` e `keywords` combinando `displayName` e `name` canônico da própria categoria e do Pai, garantindo busca sem acento e desambiguação de nomes repetidos.

Consequences:
Seleção muito mais rápida e escalável em `TransactionFormSheet`, `TransactionFiltersSheet`, `FiscalNoteReaderSheet`, `CategoryFormSheet` (seletor de Pai) e `CategoryDeleteDialogs` (merge). Exige cuidado explícito com foco/scroll de `Popover` dentro de `Sheet` (`modal={false}` no `Popover`) e cobertura de testes de teclado/busca.

---

## DEC-003 — Categorias pai iniciam recolhidas por padrão em `/categories`, com auto-expansão contextual

Status: accepted

Problem:
Em uma conta com 15 categorias raiz e 4–6 subcategorias em cada uma, iniciar tudo expandido transformaria a primeira dobra em uma lista longa (60–90 linhas), perdendo a clareza de escaneamento de alto nível.

Decision:
Iniciar as Categorias Pai **recolhidas por padrão** em `/categories`, exibindo um badge/pill discreto com a contagem de subcategorias (`N subcategorias`) quando houver filhas e um botão discreto `+ Subcategoria` acessível na linha/bloco expandido da Pai.
Auto-expandir automaticamente nos seguintes contextos:
1. Quando houver termo ativo em `search` e a raiz retornar `children.length > 0`;
2. Na visão `Arquivadas`, quando uma raiz ativa é exibida para hospedar subcategorias arquivadas;
3. Imediatamente após o usuário criar uma nova subcategoria sob uma Categoria Pai.

Consequences:
Mantém a tela calma e escaneável no carregamento inicial (Apple HIG / Danfy Dark) sem esconder resultados de busca, arquivadas ou itens recém-criados. O estado de expansão fica local na página (`Set<string>` por `root.id`).

---

## DEC-004 — Exibir `Pai › Subcategoria` na tabela e detalhes de transações, com lookup incluindo categorias arquivadas

Status: accepted

Problem:
1. Subcategorias podem repetir nome sob pais diferentes (`Alimentação > Outros` e `Transporte > Outros`); exibir apenas `"Outros"` na tabela de transações gera ambiguidade.
2. Em `GET /transactions?categoryId=<pai>`, o backend inclui automaticamente lançamentos de **subcategorias arquivadas** para preservar histórico. Se `TransactionsPage` buscar categorias com `includeArchived: false`, lançamentos de subcategorias arquivadas não serão encontrados no lookup e cairão no fallback `"Categoria"`.

Decision:
1. Exibir o rótulo hierárquico **`<Pai> › <Subcategoria>`** em `TransactionsTable` (desktop e mobile) e `TransactionDetailsSheet`, aplicando a herança de cor/ícone do Pai quando `colorToken` ou `iconKey` da subcategoria forem `null`.
2. Em `TransactionsPage`, consultar `useCategories` com `includeArchived: true` para alimentar o índice/lookup de exibição (garantindo nome e visual corretos até para subcategorias arquivadas), filtrando `!isArchived` estritamente ao montar as opções dos seletores (`TransactionFormSheet`, `TransactionFiltersSheet` e `FiscalNoteReaderSheet`).

Consequences:
Elimina ambiguidade de nomes repetidos e corrige o fallback `"Categoria"` para histórico arquivado sem requisições adicionais (mantém exatamente as mesmas 2 queries de categorias por tipo em `TransactionsPage`).

---

## DEC-005 — Expor `includeSubcategories` no `TransactionFiltersSheet` e sincronizar na URL apenas quando `false`

Status: accepted

Problem:
O backend `GET /transactions` passou a expandir `categoryId` de uma Categoria Pai para incluir todas as suas subcategorias por padrão (`includeSubcategories=true`), oferecendo `includeSubcategories=false` para inspecionar lançamentos diretos na Pai.

Decision:
Expor um switch/checkbox **`Incluir subcategorias`** dentro do `TransactionFiltersSheet` exclusivamente quando o `categoryId` selecionado no rascunho corresponder a uma **Categoria Pai** (`parentId === null`).
- O valor padrão é `true` (omitido da URL para manter URLs limpas e retrocompatíveis);
- Quando desmarcado (`false`) com uma Categoria Pai selecionada, persiste `includeSubcategories=false` na query string de `/transactions` e envia `includeSubcategories: false` em `GET /transactions`;
- Ao trocar para `"Todas as categorias"`, para uma subcategoria ou para visões `TRANSFER`/`ADJUSTMENT`, o parâmetro é limpo e normalizado para `true`.

Consequences:
Mantém URLs legadas 100% compatíveis, evita expor um controle sem efeito quando o usuário filtra uma subcategoria ou nenhuma categoria, e entrega paridade total com o contrato do backend.

---

## DEC-006 — Herança visual explícita via modo "Herdar da categoria pai" no `CategoryFormSheet`

Status: accepted

Problem:
No modelo do backend, `colorToken: null` e `iconKey: null` em uma subcategoria representam herança visual dinâmica da Categoria Pai, enquanto valores preenchidos representam sobrescrita explícita. O `CategoryFormSheet` atual sempre atribui um valor padrão não nulo de cor e ícone.

Decision:
Quando `parentId !== null` no `CategoryFormSheet`, exibir nas seções de **Cor** e **Ícone** uma opção explícita **`Herdar da categoria pai`** (selecionada por padrão ao criar subcategoria) com prévia da cor/ícone efetivos do Pai.
- Quando marcada, o formulário mantém `color: null` / `icon: null` e envia `null` no DTO (`POST` ou `PATCH`);
- Quando o usuário escolhe uma cor ou ícone específico, sobrescreve apenas aquele atributo;
- Quando `parentId === null` (Categoria Principal), o modo herdado não é exibido e os defaults por tipo continuam aplicados normalmente.

Consequences:
Traduz fielmente o contrato `nullable` do backend para uma UX compreensível sem obrigar o usuário a escolher cor/ícone ao criar subcategorias rápidas e permitindo reverter sobrescritas para herança na edição.

---

## DEC-007 — Criar `src/features/categories/index.ts` (`DT-03`) e invalidar `transactions` no merge (`DT-05`)

Status: accepted

Problem:
A mudança de lista plana para árvore em `GET /categories` obriga a atualizar os imports e o consumo em `transactions` e `FiscalNotesRoutePage`. Continuar importando caminhos internos de `src/features/categories/*` ampliaria a dívida `DT-03`. Além disso, `useDeleteCategoryWithMerge` ainda não invalida `['transactions']` (`DT-05`) e `CategoryDeleteDialogs` dispara a query de merge mesmo fechado.

Decision:
1. Criar `src/features/categories/index.ts` como API pública estável do módulo `categories` (tipos de árvore/item, `useCategories`, helpers de árvore/herança visual e `CategoryCombobox` / `CategoryBadge`) e migrar os consumidores alterados (`transactions`, `FiscalNotesRoutePage`) para importar via `@/features/categories`.
2. Em `useDeleteCategoryWithMerge`, invalidar também o prefixo literal `['transactions']` (evitando ciclo de import `categories -> transactions`, no mesmo padrão `FISCAL_NOTES_EXTERNAL_QUERY_KEY_PREFIXES` registrado em `docs/architecture/module-boundaries.md`).
3. Em `CategoryDeleteDialogs`, condicionar `useCategories` a `enabled: isMergeOpen`.

Consequences:
Fecha `DT-03` (para `categories`) e `DT-05`, reduz chamadas redundantes em `/categories` e preserva a fronteira acíclica entre `categories` e `transactions`.
