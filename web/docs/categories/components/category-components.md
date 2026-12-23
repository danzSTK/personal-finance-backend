---
area: categories
type: component
status: current
last_reviewed: 2026-12-04
related:
  - ../README.md
  - ../flows/list-and-filter-categories.md
  - ../flows/manage-category-lifecycle.md
  - ../decisions/two-level-subcategories-and-command-combobox.md
  - ../reference/api-and-contracts.md
---

# Arquitetura de Componentes de Categorias

## Árvore por Atomic Design (`src/features/categories/components/`)

- **Pages:**
  - `CategoriesPage`: composição da rota `/categories`, leitura/escrita da URL (`type`, `create`), busca com debounce (`CategorySearch`), alternância de arquivadas (`filterCategoryTreeForManagementView`), gestão de expansão manual e auto-expansão (`expandedIds`), paginação por raízes (`CategoriesPagination`) e orquestração de criação/edição, promoção (`usePromoteCategory`), arquivamento/restauração e exclusão/merge.
- **Organisms:**
  - `CategoriesTable`: renderização hierárquica responsiva em 2 níveis:
    - Desktop (`md+`): tree-table expansível composta por `CategoryParentRow`, `CategoryChildRow` (indentação + guia vertical + herança visual) e ação discreta `+ Subcategoria`.
    - Mobile (`< md`): `CategoryMobileCard` com `Collapsible` interno para subcategorias (sem cards aninhados) e botão discreto `+ Subcategoria`.
    - Compartilha `CategoryActionsMenu` (ações contextuais por nível e status, incluindo `Nova subcategoria`, `Editar`, `Tornar principal`, `Arquivar`, `Restaurar`, `Excluir`, com estados desabilitados e explicações preventivas para bloqueios hierárquicos).
  - `CategoryFormSheet`: criação e edição de categorias principais e subcategorias com React Hook Form + Zod (`categoryFormSchema`), seletor pesquisável **`Categoria pai`** (`CategoryCombobox` em modo `rootsOnly`), herança inicial de `includeInReports` na criação de subcategoria, modo **`Herdar da categoria pai`** (`null`) vs. sobrescrita para Cor e Ícone com overflow, bloqueio explicativo ao editar raiz com filhas conhecidas e `ApiErrorAlert` inline + `applyApiFieldErrors` (incluindo `parentId`).
  - `CategoryDeleteDialogs`: confirmação de exclusão (`AlertDialog`) com bloqueio preventivo para raiz com filhas visíveis e tratamento explícito de `CATEGORY_HAS_SUBCATEGORIES` (sem abrir merge); transição automática para merge (`Dialog`) em `CATEGORY_HAS_TRANSACTIONS` usando `CategoryHierarchyCommand` **inline** pesquisável e query lazy (`enabled: isMergeOpen`).
  - `CategoriesStatePanels`: `CategoriesEmptyState` (3 variações contextuais) e `CategoriesErrorState` (`ApiErrorAlert` + retry).
  - `CategoriesSkeleton`: estado de carregamento inicial com 6 linhas pulsantes.
- **Molecules:**
  - `CategoryVisualBadge`: badge arredondado (`sm` / `md`) de cor + ícone Lucide com identidade visual já resolvida (sem acesso à API), reutilizado em `CategoriesTable`, `CategoryHierarchyCommand`, `CategoryCombobox` e módulos consumidores.
  - `CategoryHierarchyCommand`: lista pesquisável baseada em `Command` (`cmdk`) exibindo raízes clicáveis e subcategorias indentadas com guia visual e herança de cor/ícone; suporta `allOption`, `rootsOnly`, `excludeCategoryId`, `selectedId` e `keywords` combinando nome/slug do Pai e da Filha para busca sem acento e desambiguação de nomes repetidos.
  - `CategoryCombobox`: combobox acessível (`Popover` com `modal={false}` + `Button` trigger `role="combobox"` + `CategoryHierarchyCommand`) reutilizado por `CategoryFormSheet`, `TransactionCategorySelect` e `TransactionFiltersSheet`.
  - `CategoryCreateButton`: CTA semântico expansível compartilhado entre cabeçalho e empty state.
  - `CategoryFormField`: wrapper de label, controle e mensagem de erro para campos do sheet.
- **Atoms / Templates:** não possui átomos ou templates próprios; utiliza `AuthAppShell` e primitivos de `src/shared/components/ui/`.

## API Pública (`src/features/categories/index.ts`)

Consumidores externos devem importar exclusivamente de `@/features/categories`:

- **Hooks de leitura:** `useCategories` (`UseCategoriesOptions`).
- **Componentes reutilizáveis:** `CategoryCombobox` (`CategoryComboboxProps`), `CategoryHierarchyCommand` (`CategoryHierarchyCommandProps`, `CategoryHierarchyAllOption`), `CategoryVisualBadge` (`CategoryVisualBadgeProps`, `CategoryVisualBadgeSize`).
- **Tipos de domínio:** `Category`, `CategoryTreeItem`, `CategoryListResponse`, `CategoryObjectType`, `CategoryType`, `ManageableCategoryType`, `CategoryManagementType`.
- **Utilitários de árvore, hierarquia e visual:** `normalizeCategoryTree`, `flattenCategoryTree`, `buildCategoryLookup` (`CategoryLookup`), `filterActiveCategoryTree`, `filterCategoryTreeForManagementView` (`CategoryManagementTreeItem`), `isRootCategory`, `isSubcategory`, `canCreateSubcategory`, `canRestoreSubcategory`, `formatCategoryHierarchyLabel`, `resolveCategoryColorOption`, `resolveCategoryIconOption`, `getCategoryColorOption`, `getCategoryColorToken`, `getCategoryIconKey`, `getCategoryIconOption`.

## Donos de Estado, Dados e Side Effects

- **Server state (TanStack Query):**
  - `CategoriesPage`: `useCategories`, `usePromoteCategory`, `useArchiveCategory`, `useUnarchiveCategory`.
  - `CategoryFormSheet`: `useCategories` (lazy com `enabled: isOpen` para listar raízes elegíveis do mesmo `type`), `useCategoryMetadata`, `useCreateCategory`, `useUpdateCategory`.
  - `CategoryDeleteDialogs`: `useCategories` (lazy com `enabled: isMergeOpen` para listar candidatas de merge), `useDeleteCategory`, `useDeleteCategoryWithMerge`.
- **URL state (`useSearchParams`):** `type` (`INCOME`; omitido para `EXPENSE`) e intenção transitória `create` (`EXPENSE | INCOME`, removida com `replace: true` após abrir o sheet).
- **Local UI state:** `archiveView`, `page`, `limit`, `isSearchOpen`, `searchDraft`, `search`, `expandedIds` (`Set<string>`), `sheetState` (`CategorySheetState`), `deleteState` (`CategoryDeleteState`) em `CategoriesPage`; `targetCategoryId` em `CategoryDeleteDialogs`.
- **Formulário e schema:** `categoryFormSchema` (`src/features/categories/schemas/category.schema.ts`) validando `parentId` (UUID opcional / `null`), `displayName` (2–120), `description` (até 255, vazio → `null`), `color` (até 20, `null` quando herdado), `icon` (até 100, `null` quando herdado), `includeInReports` (boolean) e `sortOrder` (inteiro `0..2147483647`, limite do backend).

## Dependências (`shared` e Cross-Feature)

- **Shared (`src/shared/`):** `ApiErrorAlert`, `Button`, `Collapsible`, `Command`, `Input`, `Popover`, `Textarea`, `Sheet`, `AlertDialog`, `Dialog`, `DropdownMenu`, `Select`, `Table`, `cn`, `use-toast`, `src/shared/errors/*`.
- **Dependências em `auth`:** `api` (`@/features/auth/api/auth.api` — `DT-01`) e `AuthAppShell` (`@/features/auth/components/templates/AuthAppShell` — `DT-02`).
- **Consumidores cross-feature (via `@/features/categories`):**
  - `transactions`: `useCategories`, `CategoryCombobox`, `CategoryVisualBadge`, tipos `Category`/`CategoryTreeItem` e utilitários de árvore, lookup e herança visual.
  - `src/app/pages/FiscalNotesRoutePage.tsx`: `useCategories`, `filterActiveCategoryTree`, `flattenCategoryTree`, `buildCategoryLookup` e `formatCategoryHierarchyLabel`.
  - `src/app/routes/index.tsx`: `CategoriesPage` para a rota `/categories`.

## Limites de Importação

- Nenhum módulo externo deve importar caminhos internos de `src/features/categories/*` (apenas o barrel público `@/features/categories`, com exceção do registro de rota em `src/app/routes/index.tsx`).
- `categories` **não** importa nenhum módulo de `transactions` nem `fiscal-notes`; a invalidação de cache de transações no merge usa o prefixo literal `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions` (`['transactions']`).
