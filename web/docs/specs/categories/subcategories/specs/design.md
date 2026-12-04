---
area: categories
feature: subcategories
type: spec-design
status: current
last_reviewed: 2026-12-04
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../categories/README.md
  - ../../../../transactions/README.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../architecture/api-error-handling.md
  - ../../../../design-system/danfy-finance-design-system.md
  - ../../../../design-system/material-3-reference.md
---

# Design — Subcategorias em 2 Níveis e Consumo Hierárquico

## 1. Visão Geral Arquitetural

A evolução de `GET /categories` para retornar uma **árvore em 2 níveis** (`CategoryTreeItem[]`, cada raiz com `parentId: null` e `children: Category[]`) impacta três camadas do frontend:

```mermaid
flowchart TD
  API["Backend API\nGET /categories (árvore)\nPOST/PATCH /categories (parentId)\nGET /transactions (includeSubcategories)"]
  Errors["src/shared/errors/\napiErrorCodes + resolveApiError (+6 códigos)"]
  CatPub["src/features/categories/index.ts\n(API pública — DT-03)"]
  CatPage["CategoriesPage\n(/categories: tree-table desktop + collapsible mobile)"]
  TxMod["src/features/transactions/\n(Combobox Command, Pai › Filha, includeSubcategories)"]
  FnRoute["src/app/pages/FiscalNotesRoutePage.tsx\n(achata árvore ativa -> FiscalNoteReaderSheet)"]
  FnMod["src/features/fiscal-notes/\n(sem acoplamento novo — mantém fronteira acíclica)"]

  API --> CatPub
  API --> TxMod
  Errors --> CatPage
  Errors --> TxMod
  CatPub --> CatPage
  CatPub --> TxMod
  CatPub --> FnRoute
  TxMod --> FnRoute
  FnRoute --> FnMod
```

### Fronteiras entre Módulos (`docs/architecture/module-boundaries.md`)

- **Criação de `src/features/categories/index.ts` (`DT-03`):** expõe a API pública do módulo `categories`:
  - **Tipos:** `Category`, `CategoryTreeItem`, `CategoryListResponse`, `CategoryType`, `ManageableCategoryType`, `CategoryManagementType`, `CategoryResolvedOption`.
  - **Queries:** `useCategories`.
  - **Utilitários de árvore e visual:** `flattenCategoryTree`, `buildCategoryLookup`, `filterActiveCategoryTree`, `resolveCategoryColorOption`, `resolveCategoryIconOption`, `formatCategoryHierarchyLabel`, `getCategoryColorOption`, `getCategoryColorToken`, `getCategoryIconKey`, `getCategoryIconOption`.
  - **Componentes reutilizáveis:** `CategoryCombobox`, `CategorySelectLabel`.
- **Fronteira acíclica `categories` ↔ `transactions`:**
  - `transactions` importa de `categories` exclusivamente via `@/features/categories`;
  - `categories` **não** importa de `transactions`. Para fechar `DT-05`, `useDeleteCategoryWithMerge` invalida o prefixo literal `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions` (`['transactions'] as const`) definido em `category.constants.ts` (mesmo padrão `FISCAL_NOTES_EXTERNAL_QUERY_KEY_PREFIXES`).
- **Fronteira acíclica `fiscal-notes`:**
  - `src/features/fiscal-notes/` permanece sem nenhum import de `categories` ou `transactions`; `FiscalNotesRoutePage` e `TransactionsPage` convertem a árvore ativa de despesas (`flattenCategoryTree(filterActiveCategoryTree(...))`) para `FiscalNoteCategoryOption[]` (com `displayName` contextualizado quando subcategoria) e repassam a árvore para `TransactionCategorySelect`.

---

## 2. Rotas e Estado em URL

### `/categories` (sem novas rotas)

- Mantém `?type=INCOME` (omitido para `EXPENSE`) e `?create=EXPENSE|INCOME` (transitório, limpo com `{ replace: true }`).
- Estado de expansão das categorias pai (`expandedIds: Set<string>`) permanece local em `CategoriesPage` (efêmero de visualização), complementado por auto-expansão derivada quando:
  - `search.trim() !== ''` (todas as raízes retornadas com `children.length > 0`);
  - `archiveView === 'archived'` e a raiz está ativa (`!root.isArchived`) hospedando filhas arquivadas;
  - logo após `useCreateCategory` retornar sucesso com `created.parentId !== null` (adiciona `created.parentId` em `expandedIds`).

### `/transactions` (`src/features/transactions/utils/transactionUrl.utils.ts`)

- Novo parâmetro de URL opcional: **`includeSubcategories`**.
- **Regra de serialização e parse:**
  - Em `TransactionAdvancedFilters` e `TransactionUrlState.filters`: adicionar `includeSubcategories: boolean` (default `true`).
  - `parseTransactionUrlState`:
    - Quando `view === 'TRANSFER' || view === 'ADJUSTMENT'` ou `categoryId === null`: sempre `includeSubcategories: true`.
    - Quando `categoryId !== null` e `searchParams.get('includeSubcategories') === 'false'`: `includeSubcategories: false`.
    - Qualquer outro valor ou ausência: `includeSubcategories: true`.
  - `buildTransactionSearchParams`:
    - Grava `includeSubcategories=false` **apenas** quando `nextView !== 'TRANSFER' && nextView !== 'ADJUSTMENT' && nextCategoryId !== null && nextIncludeSubcategories === false`.
    - Em qualquer outro caso, omite o parâmetro da URL.
    - Quando `patch` trocar `categoryId` para `null` (ou `view` para `TRANSFER`/`ADJUSTMENT`), normaliza automaticamente `includeSubcategories` para `true`.

---

## 3. Contratos de Dados, Tipos e Utilitários

### 3.1 Tipos em `src/features/categories/types/category.types.ts`

```ts
export type CategoryObjectType = 'category.item' | 'category.tree_item'

export interface Category {
  object?: CategoryObjectType
  id: string
  parentId: string | null
  name: string
  displayName: string
  description: string | null
  type: CategoryType
  colorToken: string | null
  iconKey: string | null
  color?: string | null
  icon?: string | null
  isSystem: boolean
  includeInReports: boolean
  isArchived: boolean
  archivedAt: string | null
  sortOrder: number
  isEditable: boolean
  isVisibleInManagement: boolean
  createdAt: string
  updatedAt: string
}

export interface CategoryTreeItem extends Category {
  parentId: null
  children: Category[]
}

export interface CategoryListResponse {
  object?: 'category.list'
  data: CategoryTreeItem[]
  meta: CategoryListMeta
}

export type GetCategoryResponse = CategoryTreeItem | Category

export interface CreateCategoryDto {
  parentId?: string | null
  displayName: string
  type?: ManageableCategoryType
  description?: string | null
  colorToken?: string | null
  iconKey?: string | null
  includeInReports?: boolean
  sortOrder?: number
}

export interface UpdateCategoryDto {
  parentId?: string | null
  displayName?: string
  description?: string | null
  colorToken?: string | null
  iconKey?: string | null
  includeInReports?: boolean
  sortOrder?: number
}
```

### 3.2 Estado de UI em `src/features/categories/types/category-ui.types.ts`

```ts
export type CategorySheetState =
  | {
      mode: 'create'
      type: CategoryManagementType
      initialParent?: CategoryTreeItem | null
    }
  | {
      mode: 'edit'
      category: Category
      parent?: CategoryTreeItem | null
      hasKnownChildren?: boolean
    }
  | null

export type CategoryDeleteState =
  | {
      mode: 'confirm'
      category: Category
      hasKnownChildren?: boolean
    }
  | {
      mode: 'merge'
      category: Category
    }
  | null
```

### 3.3 Utilitários de Árvore e Herança Visual (`src/features/categories/utils/category.utils.ts`)

1. **`isSubcategory(category)` / `isRootCategory(category)`:** baseados em `category.parentId !== null` / `category.parentId === null`.
2. **`normalizeCategoryTree(items: Array<Category | CategoryTreeItem>): CategoryTreeItem[]`:** garante `children: item.children ?? []` e `parentId: item.parentId ?? null`, mantendo resiliência defensiva caso mocks/testes passem listas legadas sem `children`.
3. **`flattenCategoryTree(roots: CategoryTreeItem[]): Category[]`:** achata em ordem determinística `[root1, ...root1.children, root2, ...root2.children]`.
4. **`buildCategoryLookup(roots: CategoryTreeItem[])`:** retorna `{ byId: Map<string, Category>, parentById: Map<string, CategoryTreeItem> }` para acesso $O(1)$ em tabelas, detalhes e seletores.
5. **`resolveCategoryColorOption(category, parent, fallbackType)`:**
   - Usa `getCategoryColorToken(category)`; se `null` e houver `parent`, usa `getCategoryColorToken(parent)`; cai no default do `fallbackType` apenas se ambos forem `null`.
6. **`resolveCategoryIconOption(category, parent)`:**
   - Usa `getCategoryIconKey(category)`; se `null` e houver `parent`, usa `getCategoryIconKey(parent)`; cai no fallback de `CATEGORY_ICON_OPTIONS` apenas se ambos forem `null`.
7. **`formatCategoryHierarchyLabel(category, parent)`:**
   - Se `parent` existir: `` `${parent.displayName} › ${category.displayName}` ``;
   - Caso contrário: `category.displayName`.
8. **`filterCategoryTreeForManagementView(roots, activeType, archiveView)`:**
   - Filtra `root.type === activeType`;
   - Se `archiveView === 'active'`: mantém apenas raízes `!root.isArchived` com `children` filtrados por `!child.isArchived`;
   - Se `archiveView === 'archived'`:
     - Se `root.isArchived === true`: mantém a raiz e suas `children` arquivadas (`child.isArchived === true`);
     - Se `root.isArchived === false`: mantém a raiz **somente se** possuir ao menos uma filha arquivada (`archivedChildren.length > 0`), exibindo sob ela apenas `archivedChildren` e marcando um metadado de visualização (`isContextOnlyActiveParent: true`) para auto-expansão e rótulo de contexto.
9. **`filterActiveCategoryTree(roots, filterType?)`:** retorna apenas raízes ativas (`!root.isArchived`) com filhas ativas (`!child.isArchived`), opcionalmente filtrado por `type`.
10. **`canCreateSubcategory(category)`:** `canManageCategory(category) && !category.isArchived && category.parentId === null`.
11. **`canRestoreSubcategory(category, parent)`:** `canRestoreCategory(category) && (!parent || !parent.isArchived)`.

### 3.4 Schema Zod (`src/features/categories/schemas/category.schema.ts`)

Adicionar `parentId`:

```ts
parentId: z.preprocess(emptyStringToNull, z.string().uuid().nullable()),
```

- `color` e `icon` já aceitam `.nullable()`.
- Na submissão de `CategoryFormSheet`:
  - Quando `values.parentId === null` (Categoria Principal): se `color` ou `icon` vier `null`, aplica default explícito do tipo (ou o estado do form já mantém preenchido ao sair de subcategoria para raiz).
  - Quando `values.parentId !== null` (Subcategoria): `color: null` envia `colorToken: null` (herda do pai) e `icon: null` envia `iconKey: null` (herda do pai).

---

## 4. Donos de Estado, Queries e Mutations

### 4.1 `src/features/categories/api/queries.ts`

- **`useCategories(params, options?: { enabled?: boolean })`:**
  - Adicionar `options?: { enabled?: boolean }` (default `true`) para permitir uso lazy em `CategoryFormSheet` (lista de pais elegíveis), `CategoryDeleteDialogs` (destinos de merge) e demais consumidores.
  - Retorna `CategoryListResponse` (`data: CategoryTreeItem[]`).
  - Mantém `queryKey: CATEGORY_QUERY_KEYS.list(params)`, `staleTime: 30_000`, `retry < 2`.
- **`useCategory(categoryId, options?: { includeArchived?: boolean })`:**
  - Atualiza retorno para `GetCategoryResponse` e repassa `includeArchived` opcional quando definido.

### 4.2 `src/features/categories/api/mutations.ts`

- **`useCreateCategory()`:** envia `CreateCategoryDto` (com `parentId` opcional); invalida `CATEGORY_QUERY_KEYS.categories`; toast diferenciado (*"Subcategoria criada"* quando `category.parentId !== null`, *"Categoria criada"* quando raiz).
- **`useUpdateCategory()`:** envia `UpdateCategoryDto` (incluindo `parentId` quando alterado ou sempre coerente no edit); invalida `CATEGORY_QUERY_KEYS.categories`.
- **`usePromoteCategory()`** (ou chamada dedicada via `useUpdateCategory` / mutation dedicada `PATCH /categories/:id` com `{ parentId: null }`):
  - Usada pela ação rápida **`Tornar principal`** no menu `⋮` de subcategorias;
  - Invalida `CATEGORY_QUERY_KEYS.categories`;
  - Em sucesso: toast *"Subcategoria promovida"* (*"`<nome>` agora é uma categoria principal."*).
  - Em erro: `showApiErrorToast(error, 'categories.update')`.
- **`useArchiveCategory()` / `useUnarchiveCategory()`:** mantêm `showApiErrorToast` em erro, agora cobrindo automaticamente `CATEGORY_HAS_ACTIVE_SUBCATEGORIES` e `CATEGORY_PARENT_ARCHIVED`.
- **`useDeleteCategoryWithMerge()` (`DT-05`):**
  - Após sucesso, invalida `CATEGORY_QUERY_KEYS.categories` **e** `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions` (`['transactions']`, `exact: false`).

### 4.3 `src/features/transactions/api/queries.ts` e `types/transaction.types.ts`

- Adicionar `includeSubcategories?: boolean` em `ListTransactionsParams`.
- Em `TransactionsPage`:
  - `listParams` passa `includeSubcategories: filters.categoryId && !filters.includeSubcategories ? false : undefined` (quando `true` ou sem `categoryId`, omite para usar o default `true` do backend; quando `false`, envia explicitamente `includeSubcategories=false`).
  - `useCategories` para `EXPENSE` e `INCOME` em `TransactionsPage` usa `includeArchived: true` (`limit: 100`) para montar:
    - `categoryTreeAll` + `categoryLookup` (inclui arquivadas para `TransactionsTable` e `TransactionDetailsSheet`);
    - `activeCategoryTrees` (filtrado via `filterActiveCategoryTree`) para `TransactionFormSheet`, `TransactionFiltersSheet` e `FiscalNoteReaderSheet`.

---

## 5. Mapeamento de Erros da API (`src/shared/errors/`)

### 5.1 Novos Códigos em `src/shared/errors/apiErrorCodes.ts`

```ts
categoryParentNotFound: 'CATEGORY_PARENT_NOT_FOUND',
categoryParentArchived: 'CATEGORY_PARENT_ARCHIVED',
categoryParentTypeMismatch: 'CATEGORY_PARENT_TYPE_MISMATCH',
categoryHierarchyDepthExceeded: 'CATEGORY_HIERARCHY_DEPTH_EXCEEDED',
categoryHasActiveSubcategories: 'CATEGORY_HAS_ACTIVE_SUBCATEGORIES',
categoryHasSubcategories: 'CATEGORY_HAS_SUBCATEGORIES',
```

### 5.2 Copy e Superfícies de Recuperação (`src/shared/errors/resolveApiError.ts`)

| Código | HTTP | Título | Descrição (PT-BR acionável) | Recovery | Superfície |
| --- | ---: | --- | --- | --- | --- |
| `CATEGORY_PARENT_NOT_FOUND` | `404` | Categoria principal indisponível | A categoria principal escolhida não existe mais ou não pode receber subcategorias. Escolha outra opção. | `correct-fields` | `ApiErrorAlert` (`CategoryFormSheet`) / `showApiErrorToast` (`unarchive`) |
| `CATEGORY_PARENT_ARCHIVED` | `409` | Categoria principal arquivada | Restaure a categoria principal antes de criar, mover ou restaurar uma subcategoria nela. | `correct-fields` | `ApiErrorAlert` (`CategoryFormSheet`) / `showApiErrorToast` (`unarchive`) |
| `CATEGORY_PARENT_TYPE_MISMATCH` | `409` | Tipo incompatível com a categoria principal | Escolha uma categoria principal do mesmo tipo (receita ou despesa). | `correct-fields` | `ApiErrorAlert` (`CategoryFormSheet`) |
| `CATEGORY_HIERARCHY_DEPTH_EXCEEDED` | `409` | Limite de níveis atingido | Subcategorias aceitam apenas 2 níveis. Escolha uma categoria principal ou mova/remova subcategorias vinculadas (inclusive arquivadas) antes de rebaixar esta categoria. | `correct-fields` | `ApiErrorAlert` (`CategoryFormSheet`) |
| `CATEGORY_HAS_ACTIVE_SUBCATEGORIES` | `409` | Existem subcategorias ativas | Arquive ou mova todas as subcategorias ativas antes de arquivar esta categoria principal. | `none` | `showApiErrorToast` (`categories.archive`) |
| `CATEGORY_HAS_SUBCATEGORIES` | `409` | Esta categoria possui subcategorias | Mova ou exclua todas as subcategorias vinculadas (ativas e arquivadas) antes de excluir esta categoria principal. | `none` | `ApiErrorAlert` (`CategoryDeleteDialogs` — **não** abre merge) |

Em `CategoryFormSheet`, estender `fieldMap` de `applyApiFieldErrors` com `parentId: 'parentId'`.

---

## 6. Arquitetura de Componentes (Atomic Design + Design System)

### 6.1 Novos / Atualizados em `src/features/categories/components/`

| Nível | Componente | Responsabilidade |
| --- | --- | --- |
| `molecules` | `CategoryVisualBadge.tsx` | Renderiza o quadrado arredondado de cor + ícone Lucide com suporte a `size: 'sm' \| 'md'` (`h-7 w-7`, `h-8 w-8`, `h-10 w-10`) e herança visual já resolvida (sem lógica de API). |
| `molecules` | `CategoryHierarchyCommand.tsx` | Lista pesquisável baseada em `Command` (`cmdk`: `CommandInput`, `CommandList`, `CommandEmpty`, `CommandItem`). Aceita árvore `CategoryTreeItem[]`, opção opcional no topo (`allOption`, ex.: `"Todas as categorias"` ou `"Nenhuma (Categoria principal)"`), modo `rootsOnly?: boolean`, `excludeCategoryId?: string`, `selectedId`, e `onSelect`. Renderiza cada Pai clicável + subcategorias indentadas (`pl-7` + guia vertical `border-l border-border`) com ícone/cor herdados e `keywords` incluindo nome/slug do Pai e da Filha para busca sem acento e desambiguação de nomes repetidos. |
| `molecules` | `CategoryCombobox.tsx` | Combobox acessível combinando `Popover` (`modal={false}` para conviver bem dentro de `Sheet`/`Dialog`) + `Button` trigger (mostrando `CategoryVisualBadge` + rótulo `Pai › Filha` ou placeholder + `ChevronsUpDown`) + `CategoryHierarchyCommand`. Usado por `CategoryFormSheet` (modo `rootsOnly`), `TransactionCategorySelect` e `TransactionFiltersSheet`. |
| `organisms` | `CategoriesTable.tsx` | Evoluído para **tree-table desktop (`md:block`)** e **cards com `Collapsible` mobile (`md:hidden`)**: <br>- Desktop: `Fragment` por raiz contendo `CategoryParentRow` + (quando expandida) `CategoryChildRow[]` + linha/ação discreta `+ Nova subcategoria em <Pai>` (ou botão `+ Subcategoria` na própria linha Pai e rodapé discreto do grupo expandido). <br>- Mobile: `CategoryMobileCard` com cabeçalho da Pai, badges (incluindo contagem de subcategorias e trigger de `Collapsible`), e `CollapsibleContent` interno separado por `border-t border-border` (sem card aninhado) listando as subcategorias + botão `+ Subcategoria`. <br>- `CategoryActionsMenu`: adapta itens conforme raiz vs subcategoria e ativa vs arquivada (`Nova subcategoria`, `Editar`, `Tornar principal`, `Arquivar`, `Restaurar`, `Excluir`) com estados desabilitados + tooltips/subtítulos explicativos quando bloqueados por hierarquia conhecida. |
| `organisms` | `CategoryFormSheet.tsx` | Adiciona campo **Categoria pai** (`CategoryCombobox` com `rootsOnly`, `allOption={{ label: 'Nenhuma (Categoria principal)' }}`), alimentado por `useCategories({ page: 1, limit: 100, type: formType, search: '', includeArchived: false }, { enabled: isOpen })`. Quando `parentId !== null`: exibe opção/botão **`Herdar da categoria pai`** nas seções de Cor e Ícone com prévia do visual do Pai; inicializa `includeInReports` com o valor do Pai na criação. Quando editando raiz com `hasKnownChildren`: desabilita seletor de Pai com nota inline explicativa. |
| `organisms` | `CategoryDeleteDialogs.tsx` | <br>- Query de candidatas de merge condicionada a `enabled: isMergeOpen`. <br>- No `AlertDialog` de confirmação: se `state.hasKnownChildren`, exibe aviso inline (`bg-state-warning/10 border-state-warning/30 text-foreground`) orientando mover/excluir subcategorias primeiro e desabilita o botão `Excluir`; se o backend retornar `CATEGORY_HAS_SUBCATEGORIES`, exibe `ApiErrorAlert` inline sem abrir merge. <br>- No `Dialog` de merge: substitui lista estática pelo `CategoryHierarchyCommand` **inline** pesquisável e indentado, mostrando todas as raízes e subcategorias ativas do mesmo `type` (excluindo apenas a categoria origem e destacando sutilmente `"Categoria principal"` quando a opção for o próprio Pai da subcategoria). |
| `pages` | `CategoriesPage.tsx` | Gerencia `expandedIds: Set<string>`, usa `filterCategoryTreeForManagementView`, calcula auto-expansão (busca ativa + raízes ativas em modo `Arquivadas`), conecta `onCreateSubcategory(parent)`, `onPromote(category)` e expande automaticamente o pai após criação de subcategoria. |

### 6.2 Atualizações em `src/features/transactions/` e `src/app/pages/`

| Arquivo | Alteração |
| --- | --- |
| `src/features/transactions/components/molecules/TransactionCategorySelect.tsx` | Refatora para usar `CategoryCombobox` (via `@/features/categories`), aceitando `CategoryTreeItem[]` (ou `Category[]` via normalização defensiva para preservar compatibilidade com testes/consumidores). Atualiza `CategorySelectLabel` para aceitar `parent?: Category \| null` e exibir `Pai › Filha` com cor/ícone herdados. |
| `src/features/transactions/components/organisms/TransactionFiltersSheet.tsx` | Substitui `<Select>` de categoria por `CategoryCombobox` com `allOption={{ label: 'Todas as categorias' }}`. Detecta se o `draft.categoryId` selecionado é uma Categoria Pai (`parentId === null`); se sim, renderiza o toggle **`Incluir subcategorias`** (estilizado no mesmo padrão de switch acessível de `CategoryFormSheet`, com texto explicativo); se trocar para subcategoria ou `"Todas as categorias"`, oculta o toggle e seta `draft.includeSubcategories = true`. |
| `src/features/transactions/components/organisms/TransactionsTable.tsx` | Usa `buildCategoryLookup` + `resolveCategoryColorOption`/`resolveCategoryIconOption`/`formatCategoryHierarchyLabel` para exibir `Pai › Subcategoria` (com `title` completo e truncamento seguro) e herança visual na tabela desktop e lista mobile. |
| `src/features/transactions/components/organisms/TransactionDetailsSheet.tsx` | Usa os mesmos helpers hierárquicos para exibir `Pai › Subcategoria` e cor/ícone efetivos no campo `Categoria`. |
| `src/features/transactions/utils/transaction.utils.ts` | Evolui `getCategoryName` (e helper `getCategoryDisplay`) para resolver `Pai › Subcategoria` a partir da árvore ou lookup sem quebrar transações `TRANSFER` e `ADJUSTMENT`. |
| `src/features/transactions/components/pages/TransactionsPage.tsx` | Carrega `useCategories` com `includeArchived: true` para lookup completo; filtra árvores ativas para seletores e `fiscalNoteCategories` (incluindo subcategorias ativas); conecta `filters.includeSubcategories` à URL, ao `listParams` de `useTransactions`, ao `hasAdvancedFilters` e ao `clearFilters`. |
| `src/app/pages/FiscalNotesRoutePage.tsx` | Importa `useCategories`, `filterActiveCategoryTree`, `flattenCategoryTree`, `buildCategoryLookup` e `formatCategoryHierarchyLabel` via `@/features/categories`; monta `expenseCategoryTree` para `TransactionCategorySelect` e `fiscalNoteCategories` achatado (raízes + subcategorias ativas) para `FiscalNoteReaderSheet`. |

---

## 7. Design System (Danfy Dark + Material 3)

- **Tokens exclusivos:** `bg-card`, `bg-secondary`, `bg-accent`, `border-border`, `text-foreground`, `text-muted-foreground`, `text-primary`/`bg-primary`, `state-income`, `state-expense`, `state-warning`, `state-info`, `destructive`. Zero hex hardcoded em componentes (os hex de swatch vêm exclusivamente do catálogo oficial de metadados de categoria em `CATEGORY_COLOR_OPTIONS` / `GET /categories/metadata`).
- **Hierarquia visual sem depender apenas de cor:**
  - Categorias Pai: avatar `h-10 w-10`, fonte `font-medium`/`font-semibold`, chevron `ChevronRight`/`ChevronDown` com transição suave (`motion-reduce:transition-none`), pill discreta `bg-secondary text-muted-foreground` com contagem (`2 subcategorias`).
  - Subcategorias na tabela: linha com fundo sutil diferenciado (`bg-secondary/20 hover:bg-secondary/50`), recuo `pl-11` com conector vertical `border-l-2 border-border`, avatar `h-8 w-8`, label discreta `Subcategoria` ou contexto visual claro sem poluição.
  - Botão rápido `+ Subcategoria`: variante M3 **Text / Ghost** (`variant="ghost"`, `size="sm"`), de baixa ênfase para não competir com o botão primário `Nova categoria` no topo da tela.
  - Ação `Excluir`: `destructive` (nunca `state-expense`).
- **Acessibilidade:**
  - Botões de expandir/recolher usam `aria-expanded={isExpanded}`, `aria-controls={`category-children-${root.id}`}` e `aria-label={`Expandir subcategorias de ${root.displayName}`}` / `Recolher...`;
  - `CategoryCombobox` trigger usa `role="combobox"`, `aria-expanded`, `aria-label` e `aria-invalid`;
  - No `CommandItem`, `value={`${category.id} ${parent ? parent.displayName : ''} ${category.displayName}`}` garante unicidade absoluta mesmo quando duas subcategorias têm o mesmo `displayName` sob pais diferentes (`Alimentação > Outros` e `Transporte > Outros`).

---

## 8. Estratégia de Testes (Vitest + Testing Library)

1. **`src/features/categories/utils/category.utils.test.ts` (novo):**
   - `normalizeCategoryTree`, `flattenCategoryTree`, `buildCategoryLookup`;
   - herança visual (`resolveCategoryColorOption`, `resolveCategoryIconOption`) para cor/ícone `null` vs sobrescrito vs pai também `null`;
   - `formatCategoryHierarchyLabel`;
   - `filterCategoryTreeForManagementView` (ativas vs arquivadas, incluindo raiz ativa com filha arquivada).
2. **`src/shared/errors/resolveApiError.test.ts` (atualizar/verificar):**
   - Garantir mapeamento dos 6 novos códigos de erro de subcategorias com título, descrição em PT-BR e `recovery` esperados.
3. **`src/features/categories/components/organisms/CategoryFormSheet.test.tsx` (expandir):**
   - Criar subcategoria pré-selecionada: envia `parentId`, herda `includeInReports` do pai, envia `colorToken: null` e `iconKey: null` no modo herdado;
   - Sobrescrever cor/ícone na subcategoria envia tokens escolhidos; voltar para "Herdar da categoria pai" envia `null`;
   - Editar subcategoria: trocar pai e promover para principal (`parentId: null`);
   - Editar raiz com filhas: campo Categoria pai desabilitado com explicação;
   - Tratar `409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED` e `409 CATEGORY_PARENT_ARCHIVED` com `ApiErrorAlert` preservando valores.
4. **`src/features/categories/components/organisms/CategoriesTable.test.tsx` e `CategoryDeleteDialogs.test.tsx` (novos):**
   - Renderização recolhida por padrão, expansão/recolhimento por clique/teclado, botão `+ Subcategoria`, herança visual nas filhas;
   - Ações desabilitadas/orientadas para arquivar pai com filhas ativas e restaurar filha com pai arquivado;
   - Delete de pai com filhas bloqueado (`CATEGORY_HAS_SUBCATEGORIES` não abre merge);
   - Delete-with-merge de subcategoria listando o próprio Pai e outras subcategorias em `Command` pesquisável + invalidação de `['categories']` e `['transactions']` + query lazy (`enabled: isMergeOpen`).
5. **`src/features/categories/components/pages/CategoriesPage.test.tsx` (novo):**
   - Auto-expansão durante `search`;
   - Visão `Arquivadas` exibindo raiz ativa com filha arquivada e permitindo restaurar a filha;
   - Ação rápida `Tornar principal` enviando `PATCH /categories/:id` com `{ parentId: null }`.
6. **Consumidores em `transactions` e `fiscal-notes`:**
   - `src/features/transactions/utils/transactionUrl.utils.test.ts`: parse/serialize de `includeSubcategories=false`, omissão quando `true`, reset ao limpar `categoryId` ou mudar `view` para `TRANSFER`/`ADJUSTMENT`;
   - `src/features/transactions/components/molecules/TransactionCategorySelect.test.tsx` (novo): busca por nome do Pai, busca por nome da Subcategoria, busca sem acento, desambiguação de `Alimentação > Outros` vs `Transporte > Outros`, seleção por teclado;
   - `src/features/transactions/components/organisms/TransactionFiltersSheet.test.tsx` (novo): exibição condicional do toggle `Incluir subcategorias` apenas para Categoria Pai, ocultação/reset para subcategoria e `"Todas as categorias"`;
   - `src/features/transactions/components/organisms/TransactionsTable.test.tsx`, `TransactionDetailsSheet.test.tsx` e `TransactionFormSheet.test.tsx`: exibição `Pai › Subcategoria` com herança visual (inclusive subcategoria arquivada) e criação/edição de transação escolhendo subcategoria no Combobox;
   - `src/app/pages/FiscalNotesRoutePage.test.tsx` (novo ou atualização): confirmar que subcategorias ativas de despesa aparecem no seletor e são aceitas no `FiscalNoteReaderSheet`.

---

## 9. Impacto Documental (Modular Live Documentation)

Na conclusão da implementação, atualizar na mesma entrega:

- `docs/categories/README.md`
- `docs/categories/concepts/category-model-and-ownership.md`
- `docs/categories/flows/list-and-filter-categories.md`
- `docs/categories/flows/manage-category-lifecycle.md`
- `docs/categories/components/category-components.md`
- `docs/categories/reference/api-and-contracts.md`
- `docs/categories/decisions/` (nova decisão consolidando hierarquia em 2 níveis, herança visual e Combobox pesquisável sem DnD)
- `src/features/categories/AGENTS.md`
- `docs/transactions/flows/list-filter-and-kpis.md`, `docs/transactions/reference/api-and-contracts.md` e `src/features/transactions/AGENTS.md`
- `docs/architecture/module-boundaries.md` (atualizar `DT-03` para refletir `src/features/categories/index.ts` e remover/marcar resolvida `DT-05`)
