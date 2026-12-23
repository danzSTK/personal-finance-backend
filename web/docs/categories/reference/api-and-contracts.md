---
area: categories
type: reference
status: current
last_reviewed: 2026-12-08
related:
  - ../README.md
  - ../flows/list-and-filter-categories.md
  - ../flows/manage-category-lifecycle.md
  - ../../architecture/api-error-handling.md
  - ../../architecture/module-boundaries.md
  - ../../budgets/reference/api-and-contracts.md
---

# Referência — API, Rotas, Erros e Gaps de `categories`

## Rotas Frontend e Parâmetros de URL

| Rota | Guard | Parâmetros de URL | Observação |
| --- | --- | --- | --- |
| `/categories` | `PrivateRoute` | `type=INCOME` (omitido para `EXPENSE`), `create=EXPENSE\|INCOME` (transitório, limpo com `replace: true`) | Título `Danfy \| Categorias` |

## Contratos Principais (`src/features/categories/types/category.types.ts`)

- **`Category`:** inclui `object?: 'category.item' | 'category.tree_item'`, `parentId: string | null`, `colorToken: string | null`, `iconKey: string | null`, `includeInReports`, `isArchived`, `isSystem`, `isEditable`, `isVisibleInManagement`, `sortOrder`.
- **`CategoryTreeItem`:** estende `Category` com `parentId: null` e `children: Category[]`.
- **`CategoryListResponse`:** `{ object?: 'category.list', data: CategoryTreeItem[], meta: CategoryListMeta }`, com paginação orientada às raízes.
- **`GetCategoryResponse`:** `CategoryTreeItem | Category`.
- **`CreateCategoryDto` / `UpdateCategoryDto`:** suportam `parentId?: string | null`, `colorToken?: string | null`, `iconKey?: string | null`; `type` existe apenas em `CreateCategoryDto`.

## Endpoints Consumidos e Query Keys

| Operação | Hook (`src/features/categories/api/`) | Query Key (`CATEGORY_QUERY_KEYS`) | Cache / Invalidação |
| --- | --- | --- | --- |
| `GET /categories` | `useCategories(params, options?: { enabled?: boolean })` | `['categories', params]` | `staleTime: 30_000`, `retry < 2`; suporta execução lazy (`enabled: isOpen` / `enabled: isMergeOpen`) |
| `GET /categories/:id` | `useCategory(categoryId, options?: { includeArchived?: boolean; enabled?: boolean })` *(sem consumidor ativo)* | `['categories', 'detail', id \| 'idle']` ou `[..., { includeArchived }]` | Defaults do `QueryClient` |
| `GET /categories/metadata` | `useCategoryMetadata()` | `['categories', 'metadata']` | `staleTime: 600_000` (10m), `retry < 2` |
| `POST /categories` | `useCreateCategory()` | — | Invalida `['categories']` e `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.budgets` (`['budgets']`, `exact: false`) |
| `PATCH /categories/:id` | `useUpdateCategory()` | — | Invalida `['categories']` e `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.budgets` (`['budgets']`, `exact: false`) |
| `PATCH /categories/:id` (`{ parentId: null }`) | `usePromoteCategory()` | — | Invalida `['categories']` e `['budgets']` (`exact: false`); toast `Subcategoria promovida` / `showApiErrorToast('categories.update')` |
| `PATCH /categories/:id/archive` | `useArchiveCategory()` | — | Invalida `['categories']` e `['budgets']` (`exact: false`) |
| `PATCH /categories/:id/unarchive` | `useUnarchiveCategory()` | — | Invalida `['categories']` e `['budgets']` (`exact: false`) |
| `DELETE /categories/:id` | `useDeleteCategory()` | — | Invalida `['categories']` e `['budgets']` (`exact: false`) |
| `POST /categories/:id/delete-with-merge` | `useDeleteCategoryWithMerge()` | — | Invalida `['categories']`, `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.budgets` (`['budgets']`) **e** `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions` (`['transactions']`, `exact: false`) |

## Códigos de Erro Mapeados (`src/shared/errors/`)

| Código | Recuperação configurada | Superfície principal |
| --- | --- | --- |
| `CATEGORY_HAS_TRANSACTIONS` | `choose-target` | Transição automática para merge em `CategoryDeleteDialogs` |
| `CATEGORY_HAS_BUDGETS` | `choose-target` | `ApiErrorAlert` (com contagem de `details.budgetsCount`) + botão `Mover para outra categoria` em `CategoryDeleteDialogs` para abrir o fluxo de merge |
| `CATEGORY_MERGE_BUDGET_CONFLICT` | `choose-target` | `ApiErrorAlert` no dialog de merge listando os meses em conflito (`details.conflictingYearMonths`, formato `MM/AAAA`) |
| `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED` | `choose-target` | `ApiErrorAlert` no dialog de merge listando os meses (`details.conflicts[].yearMonth`) onde a soma excederia o limite da categoria principal |
| `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED` | `correct-fields` | `ApiErrorAlert` em `CategoryFormSheet` (ou `showApiErrorToast` em `categories.update`) listando os meses (`details.conflicts[].yearMonth`) em conflito ao mover subcategoria |
| `CATEGORY_HAS_SUBCATEGORIES` | `none` | `ApiErrorAlert` no `AlertDialog` de exclusão (**não** transiciona para merge) ou no dialog de merge |
| `CATEGORY_HAS_ACTIVE_SUBCATEGORIES` | `none` | `showApiErrorToast` (`categories.archive`) |
| `CATEGORY_PARENT_NOT_FOUND` | `correct-fields` | `ApiErrorAlert` (`CategoryFormSheet`) ou `showApiErrorToast` (`categories.unarchive`) |
| `CATEGORY_PARENT_ARCHIVED` | `correct-fields` | `ApiErrorAlert` (`CategoryFormSheet`) ou `showApiErrorToast` (`categories.unarchive`) |
| `CATEGORY_PARENT_TYPE_MISMATCH` | `correct-fields` | `ApiErrorAlert` (`CategoryFormSheet`) |
| `CATEGORY_HIERARCHY_DEPTH_EXCEEDED` | `correct-fields` | `ApiErrorAlert` (`CategoryFormSheet`) |
| `CATEGORY_INVALID_MERGE` | `choose-target` | `ApiErrorAlert` no dialog de merge |
| `CATEGORY_NAME_ALREADY_EXISTS` | `correct-fields` | `ApiErrorAlert` em `CategoryFormSheet` ou `showApiErrorToast` em `Tornar principal` |
| `CATEGORY_UPDATE_EMPTY` | `correct-fields` | `ApiErrorAlert` em `CategoryFormSheet` |
| `INVALID_CATEGORY` | `correct-fields` | `ApiErrorAlert` em `CategoryFormSheet` |
| `TECHNICAL_CATEGORY_CANNOT_BE_CREATED` | `correct-fields` | `ApiErrorAlert` em `CategoryFormSheet` |
| `CATEGORY_NOT_FOUND` | `retry` | `ApiErrorAlert` ou `showApiErrorToast` conforme ação |
| `CATEGORY_NOT_MANAGEABLE` | `retry` | `ApiErrorAlert` ou `showApiErrorToast` conforme ação |
| `CATEGORY_INVALID_LIST_QUERY` | `retry` | `CategoriesErrorState` (`ApiErrorAlert` + retry) |
| `VALIDATION_ERROR` | `correct-fields` | `applyApiFieldErrors` (incl. `parentId`) + `ApiErrorAlert` |

Contextos registrados em `resolveApiError.ts`: `categories.list`, `categories.metadata`, `categories.create`, `categories.update`, `categories.archive`, `categories.unarchive`, `categories.delete`, `categories.merge-delete`.

## Fontes de Integração no Backend

- `personal-finance-backend:docs/categories/decisions/subcategories.md`
- `personal-finance-backend:docs/integrations/categories/README.md`
- `personal-finance-backend:docs/integrations/categories/list-categories.md`
- `personal-finance-backend:docs/integrations/categories/get-category.md`
- `personal-finance-backend:docs/integrations/categories/get-category-metadata.md`
- `personal-finance-backend:docs/integrations/categories/create-category.md`
- `personal-finance-backend:docs/integrations/categories/update-category.md`
- `personal-finance-backend:docs/integrations/categories/archive-category.md`
- `personal-finance-backend:docs/integrations/categories/unarchive-category.md`
- `personal-finance-backend:docs/integrations/categories/delete-category.md`
- `personal-finance-backend:docs/integrations/categories/delete-category-with-merge.md`
- `personal-finance-backend:docs/integrations/errors.md`

## Gaps e Símbolos Não Utilizados Observados no Código

1. **Símbolos exportados sem consumidor ativo na UI:** `useCategory`, `categoryMergeTargetParams` (`api/queries.ts`), `CATEGORY_ROUTES` (`category.constants.ts`) e contexto `'categories.metadata'` (`resolveApiError.ts`).
2. **Tipo `INVESTMENT`:** presente nos tipos de domínio (`ManageableCategoryType`), porém sem aba dedicada na interface `/categories`.
