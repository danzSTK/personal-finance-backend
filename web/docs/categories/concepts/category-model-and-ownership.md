---
area: categories
type: concept
status: current
last_reviewed: 2026-12-04
related:
  - ../README.md
  - ../flows/list-and-filter-categories.md
  - ../flows/manage-category-lifecycle.md
  - ../decisions/system-categories-are-immutable.md
  - ../decisions/two-level-subcategories-and-command-combobox.md
---

# Modelo de Categoria, Hierarquia, Propriedade e Metadados

Uma categoria classifica lançamentos financeiros (`EXPENSE` ou `INCOME`) para organização visual, filtragem e relatórios. No frontend, o domínio suporta uma **hierarquia fixa em 2 níveis** (`Categoria Principal -> Subcategorias`) e distingue **categorias de sistema** (fornecidas pela plataforma e imutáveis) de **categorias personalizadas** criadas pelo usuário autenticado.

## Identidade, Ownership e Fonte de Verdade

- **Identidade:** `id` (UUID estável retornado pelo backend).
- **Ownership:** categorias personalizadas pertencem ao usuário autenticado (escopo imposto pelo backend via sessão HttpOnly; o cliente nunca envia `userId` nem o campo canônico `name`). Categorias de sistema têm `isSystem: true`.
- **Unicidade por escopo de pai:** o nome de exibição normalizado (`name`) é único por `(userId, type, parentId)` — permitindo que subcategorias sob pais diferentes compartilhem o mesmo nome (ex.: `Alimentação › Outros` e `Transporte › Outros`), enquanto conflitos no mesmo escopo retornam `409 CATEGORY_NAME_ALREADY_EXISTS`.
- **Fonte de verdade:**
  - Árvore de categorias (`CategoryTreeItem[]`) e metadados de ícones/cores: TanStack Query (`['categories', ...]`).
  - Tipo ativo da aba (`type`) e intenção de criação (`create`): URL query string.
  - Estado visual transitório (busca expandida, página, limite, visão de arquivadas, nós expandidos `expandedIds`, sheets/dialogs abertos): estado local em `CategoriesPage`.

## Hierarquia em 2 Níveis (`parentId`)

O contrato do backend modela cada categoria com `parentId: string | null`:

- **Categoria Principal (raiz):** `parentId === null`. Em `GET /categories`, cada item de `data[]` é um `CategoryTreeItem` (`object: 'category.tree_item'`) contendo `children: Category[]` ordenados por `sortOrder ASC, displayName ASC, createdAt ASC, id ASC`.
- **Subcategoria (nível 2):** `parentId !== null` (`object: 'category.item'`). Não pode ter filhas próprias (profundidade máxima fixa em 2 níveis; tentativas de criar netas ou rebaixar uma raiz que já possui filhas — ativas ou arquivadas — retornam `409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED`).
- **Elegibilidade de Categoria Pai:** apenas categorias **raiz** (`parentId === null`), **ativas** (`!isArchived`), **gerenciáveis** (`canManageCategory`) e do **mesmo `type`** podem receber subcategorias. Categorias de sistema (`isSystem: true`), técnicas (`TRANSFER`, `ADJUSTMENT`), arquivadas ou que já são subcategorias nunca são oferecidas como pai.
- **Imutabilidade de `type`:** uma subcategoria possui sempre o mesmo `type` da sua Categoria Pai (`409 CATEGORY_PARENT_TYPE_MISMATCH` se divergir). O `type` é definido apenas na criação (`CreateCategoryDto`) e permanece imutável em edição (`UpdateCategoryDto`).
- **Herança de `includeInReports` na criação:** ao criar uma subcategoria sob uma Categoria Pai, `includeInReports` inicia preenchido com o valor atual de `parent.includeInReports`, podendo ser alterado individualmente antes ou depois da criação (sem acoplamento dinâmico posterior).

## Tipos de Categoria e Escopo na Interface

| `CategoryType` | Rótulo (`CATEGORY_TYPE_LABELS`) | Semântica visual | Gerenciável em `/categories`? |
| --- | --- | --- | --- |
| `EXPENSE` | `Despesa` | `text-state-expense bg-state-expense/10` | Sim (aba padrão) |
| `INCOME` | `Receita` | `text-state-income bg-state-income/10` | Sim (`?type=INCOME`) |
| `INVESTMENT` | `Investimento` | `text-state-info bg-state-info/10` | Modelado em `ManageableCategoryType`, sem aba na UI |
| `TRANSFER` | `Transferência` | `text-state-info bg-state-info/10` | Não (técnica) |
| `ADJUSTMENT` | `Ajuste` | `text-state-info bg-state-info/10` | Não (técnica) |

## Regras de Gerenciabilidade, Arquivamento e Ausência de Cascata

Os predicados em `src/features/categories/utils/category.utils.ts` governam as ações disponíveis na UI:

- **`isRootCategory(category)` / `isSubcategory(category)`:** distinguem `parentId === null` de `parentId !== null`.
- **`canManageCategory(category)`:** verdadeiro apenas quando `category.isEditable && category.isVisibleInManagement && !category.isSystem && isManagementType(category.type)`. Controla habilitação de `Editar`, `Arquivar`, `Excluir` e `Tornar principal`.
- **`canCreateSubcategory(category)`:** verdadeiro apenas quando `canManageCategory(category) && !category.isArchived && category.parentId === null`.
- **`canRestoreCategory(category)`:** verdadeiro apenas quando `category.isArchived && !category.isSystem && isManagementType(category.type)`.
- **`canRestoreSubcategory(category, parent)`:** verdadeiro apenas quando `canRestoreCategory(category) && (!parent || !parent.isArchived)`.
- **Sem operações em cascata (invariante explícito):**
  - **Arquivar:** uma Categoria Pai não pode ser arquivada enquanto possuir subcategorias ativas (`409 CATEGORY_HAS_ACTIVE_SUBCATEGORIES`). Quando todas as subcategorias já estão arquivadas (ou não há filhas), o arquivamento da Pai é permitido.
  - **Restaurar:** uma subcategoria arquivada não pode ser restaurada enquanto sua Categoria Pai estiver arquivada (`409 CATEGORY_PARENT_ARCHIVED`).
  - **Excluir / Merge:** uma Categoria Pai não pode ser excluída (nem via merge) enquanto possuir subcategorias vinculadas — ativas ou arquivadas (`409 CATEGORY_HAS_SUBCATEGORIES`).
- **Aparência de arquivadas:** categorias ativas exibem pill `Ativa` (`state-income`); categorias arquivadas são exibidas na visão de arquivadas com `opacity-75`, pill `Arquivada` (`state-warning`), sem ação `Editar` e com `Restaurar` no lugar de `Arquivar`. Na visão `Arquivadas`, uma raiz ativa que possua filhas arquivadas aparece apenas como contexto (`isContextOnlyActiveParent`) para permitir gerenciar suas subcategorias arquivadas.

## Metadados Visuais, Herança Visual e Compatibilidade Legada

- A API expõe `colorToken: string | null` e `iconKey: string | null` (com fallback para campos legados `color` e `icon` via `getCategoryColorToken` e `getCategoryIconKey`).
- **Herança visual em subcategorias (`resolveCategoryColorOption` e `resolveCategoryIconOption`):**
  - Quando uma subcategoria possui `colorToken === null`, herda dinamicamente a cor efetiva da sua Categoria Pai (caindo no default do tipo apenas se o Pai também não tiver cor resolvida).
  - Quando possui `iconKey === null`, herda dinamicamente o ícone efetivo da Categoria Pai (caindo no fallback de `CATEGORY_ICON_OPTIONS` apenas se o Pai também não tiver ícone resolvido).
  - Preencher `colorToken` e/ou `iconKey` sobrescreve apenas o atributo correspondente na subcategoria; limpar para `null` (modo `Herdar da categoria pai`) restabelece a herança dinâmica.
  - Alterar cor ou ícone da Categoria Pai reflete automaticamente em todas as filhas que herdam aquele atributo após a invalidação da query.
- `GET /categories/metadata` fornece o catálogo oficial de cores e ícones (`staleTime: 10 min`). Quando indisponível ou vazio, `mergeCategoryIconMetadata` e `mergeCategoryColorMetadata` fazem fallback transparente para `CATEGORY_ICON_OPTIONS` (32 ícones Lucide, fallback `CircleHelp` / `wallet`) e `CATEGORY_COLOR_OPTIONS` (20 cores).
- Aliases legados de cor (`var(--state-expense)`, `var(--state-income)`, `var(--state-warning)`, `var(--state-info)`, `var(--brand)`, `coral`, `brand`) são normalizados por `LEGACY_CATEGORY_COLOR_ALIASES`.
- Padrões por tipo na criação de Categoria Principal: `EXPENSE` inicia com cor `orange` e ícone `receipt`; `INCOME` inicia com cor `emerald` e ícone `hand-coins`; `includeInReports` inicia como `true` e `sortOrder` como `0`.

## Relação com Outros Módulos

- **`transactions`:** consome a API pública `@/features/categories` (`useCategories`, `CategoryCombobox`, `CategoryVisualBadge`, `buildCategoryLookup`, `filterActiveCategoryTree`, `resolveCategoryColorOption`, `resolveCategoryIconOption`, `formatCategoryHierarchyLabel`) para filtros hierárquicos (`includeSubcategories`), criação/edição de lançamentos e exibição `Pai › Subcategoria` com herança visual (inclusive para subcategorias arquivadas).
- **`src/app/pages/FiscalNotesRoutePage.tsx`:** consome `@/features/categories` para fornecer a árvore ativa de despesas ao `TransactionCategorySelect` e a lista achatada (`flattenCategoryTree`) de raízes + subcategorias ativas ao `FiscalNoteReaderSheet`, preservando a fronteira acíclica estrita de `fiscal-notes`.
