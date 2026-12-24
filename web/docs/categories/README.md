---
area: categories
type: index
status: current
last_reviewed: 2026-12-04
related:
  - ../README.md
  - ../architecture/module-boundaries.md
  - ./concepts/category-model-and-ownership.md
  - ./flows/list-and-filter-categories.md
  - ./flows/manage-category-lifecycle.md
  - ./decisions/system-categories-are-immutable.md
  - ./decisions/delete-with-merge-preserves-history.md
  - ./decisions/responsive-list-and-metadata-catalog.md
  - ./decisions/two-level-subcategories-and-command-combobox.md
  - ./components/category-components.md
  - ./reference/api-and-contracts.md
---

# Módulo `categories`

O módulo `categories` governa o gerenciamento de categorias financeiras de despesas (`EXPENSE`) e receitas (`INCOME`) em **hierarquia de 2 níveis** (`Categoria Principal -> Subcategorias`) em `/categories`, cobrindo visualização responsiva em árvore (tree-table desktop e cards com `Collapsible` mobile), criação/edição com herança visual de cor/ícone, reorganização acessível sem Drag & Drop, proteções de ciclo de vida sem cascata, arquivamento/restauração e exclusão com merge guiado pesquisável.

Todo o código proprietário reside em `src/features/categories/`, com API pública consolidada em `src/features/categories/index.ts` e instruções locais em `src/features/categories/AGENTS.md`.

## Mapa da Documentação

### Conceitos (`concepts/`)
- [Modelo de Categoria, Hierarquia, Propriedade e Metadados](./concepts/category-model-and-ownership.md) — Hierarquia em 2 níveis (`parentId`), unicidade por escopo de pai, herança visual e de `includeInReports`, categorias de sistema vs. personalizadas e ausência de cascata.

### Fluxos (`flows/`)
- [Listagem Hierárquica, Filtros, URL State e Paginação](./flows/list-and-filter-categories.md) — Tree-table desktop e `Collapsible` mobile, recolhimento padrão com contagem, auto-expansão contextual, abas por tipo, busca debounced, visão de arquivadas (incluindo pais ativos com filhas arquivadas) e deep link `?create=`.
- [Ciclo de Vida: Criar, Editar, Reorganizar, Arquivar e Excluir/Merge](./flows/manage-category-lifecycle.md) — Criação de categorias e subcategorias, herança visual vs. sobrescrita, reorganização (`CategoryCombobox` e `Tornar principal`), proteções sem cascata e merge pesquisável inline.

### Decisões (`decisions/`)
- [DEC-001 — Categorias de sistema são imutáveis na interface](./decisions/system-categories-are-immutable.md) — Proteção explícita de `isSystem` e `isEditable` nas ações de linha.
- [DEC-002 — Exclusão com transações vinculadas transiciona para merge guiado](./decisions/delete-with-merge-preserves-history.md) — Tratamento de `CATEGORY_HAS_TRANSACTIONS` com destinos hierárquicos (raízes + subcategorias) e invalidação de `['transactions']`.
- [DEC-003 — Lista responsiva separada por breakpoint e fallback local de metadados](./decisions/responsive-list-and-metadata-catalog.md) — Tabela desktop vs. cards mobile e catálogo visual resiliente.
- [DEC-004 — Subcategorias em 2 níveis sem DnD, herança visual, árvore recolhida e Combobox `Command`](./decisions/two-level-subcategories-and-command-combobox.md) — Decisões de arquitetura e UX para hierarquia, herança `null` vs. sobrescrita, auto-expansão e seletores pesquisáveis.

### Componentes (`components/`)
- [Arquitetura de Componentes de Categorias](./components/category-components.md) — Árvore Atomic Design (`CategoryVisualBadge`, `CategoryHierarchyCommand`, `CategoryCombobox`, `CategoriesTable`, `CategoryFormSheet`, `CategoryDeleteDialogs`, `CategoriesPage`), API pública `index.ts`, donos de estado e schema Zod.

### Referência (`reference/`)
- [API, Rotas, Query Keys, Erros e Gaps](./reference/api-and-contracts.md) — Contratos em árvore, matriz completa de endpoints, 6 novos códigos de erro de hierarquia e pendências remanescentes.

## Fronteiras e Dependências

- **Código proprietário:** `src/features/categories/`
- **API pública:** `src/features/categories/index.ts` (exporta `useCategories`, `CategoryCombobox`, `CategoryHierarchyCommand`, `CategoryVisualBadge`, tipos `Category*` e utilitários de árvore, lookup e herança visual).
- **Consumidores cross-feature atuais (exclusivamente via `@/features/categories`):**
  - `transactions` consome `useCategories`, `CategoryCombobox`, `CategoryVisualBadge`, tipos `Category`/`CategoryTreeItem` e utilitários de árvore/lookup/herança visual (`TransactionsPage`, `TransactionCategorySelect`, `TransactionFiltersSheet`, `TransactionsTable`, `TransactionDetailsSheet`, `TransactionFormSheet`, `transaction.utils.ts`).
  - `src/app/pages/FiscalNotesRoutePage.tsx` consome `useCategories`, `filterActiveCategoryTree`, `flattenCategoryTree`, `buildCategoryLookup` e `formatCategoryHierarchyLabel` para alimentar o seletor hierárquico e a importação de NFC-e sem acoplar `fiscal-notes`.
  - `auth` (`AuthAppShell` / `MobileQuickActions`) e `src/app/routes/index.tsx` navegam para `/categories` e `/categories?create=EXPENSE`.
- **Dependências de entrada:** `api` de `@/features/auth/api/auth.api` (`DT-01`) e `AuthAppShell` de `@/features/auth/components/templates/AuthAppShell` (`DT-02`). Nenhuma dependência de `transactions` ou `fiscal-notes` (invalidação pós-merge via prefixo literal `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions`).

## Estado Atual de Implementação

### Implementado e Documentado
- [x] Hierarquia de categorias em 2 níveis (`Categoria Principal -> Subcategorias`) com herança visual dinâmica (`colorToken`/`iconKey` `null` vs. sobrescrita) e herança inicial de `includeInReports`.
- [x] Tree-table expansível no desktop e cards com `Collapsible` interno (sem cards aninhados) no mobile, iniciando recolhidos com pill de contagem, botão discreto `+ Subcategoria` e auto-expansão contextual (busca, arquivadas e pós-criação).
- [x] Listagem paginada por raízes por aba (`Despesas` / `Receitas`) com busca debounced (300ms) e alternância Ativas/Arquivadas (incluindo pais ativos hospedando subcategorias arquivadas).
- [x] Deep link `/categories?create=EXPENSE|INCOME` consumido por `MobileQuickActions`.
- [x] Criação, edição e reorganização sem DnD via `CategoryFormSheet` (`CategoryCombobox` em modo `rootsOnly`) e ação rápida `Tornar principal` (`usePromoteCategory`).
- [x] Arquivamento, restauração e exclusão sem cascata com proteções preventivas na UI e tratamento explícito dos 6 códigos de erro de hierarquia.
- [x] Exclusão simples com transição automática para merge guiado pesquisável (`CategoryHierarchyCommand` inline, query lazy `enabled: isMergeOpen`, aceitando raízes e subcategorias incluindo o próprio Pai) e invalidação cross-module de `['categories']` e `['transactions']`.
- [x] API pública consolidada em `src/features/categories/index.ts` consumida exclusivamente via `@/features/categories`.

### Gaps Conhecidos / Pendente
- [ ] `INVESTMENT` está modelado em `ManageableCategoryType`, mas não possui aba na tela `/categories`.
- [ ] Símbolos utilitários sem consumidor ativo na UI (`useCategory`, `categoryMergeTargetParams`, `CATEGORY_ROUTES` e contexto `'categories.metadata'`).
