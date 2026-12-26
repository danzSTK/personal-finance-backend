# Módulo `categories` — Instruções Locais

Este módulo gerencia as categorias financeiras de receitas e despesas da Danfy em **hierarquia de 2 níveis** (`Categoria Principal -> Subcategorias`), cobrindo categorias do sistema e personalizadas do usuário, herança visual de cor/ícone, reorganização acessível sem Drag & Drop, arquivamento/restauração sem cascata e exclusão segura com merge pesquisável.

## Documentação Obrigatória

Antes de planejar, editar ou revisar código neste módulo, leia:
- `docs/categories/README.md` — Índice geral, cobertura e mapa de leitura do módulo.
- `docs/categories/concepts/category-model-and-ownership.md` — Hierarquia em 2 níveis, herança visual, categorias de sistema vs. personalizadas e ausência de cascata.
- `docs/categories/flows/list-and-filter-categories.md` — Tree-table desktop, `Collapsible` mobile, auto-expansão, filtros, URL state e paginação por raízes.
- `docs/categories/flows/manage-category-lifecycle.md` — Criação, edição, reorganização (`Tornar principal`), arquivamento, restauração, exclusão e merge hierárquico.
- `docs/categories/decisions/two-level-subcategories-and-command-combobox.md` — Decisão de arquitetura/UX (2 níveis sem DnD, herança visual `null` vs. sobrescrita, árvore recolhida e Combobox `Command`).
- `docs/categories/components/category-components.md` — Árvore Atomic Design, API pública `index.ts` e donos de estado.
- `docs/categories/reference/api-and-contracts.md` — Contratos em árvore, endpoints consumidos, query keys, erros mapeados e gaps conhecidos.
- `docs/architecture/module-boundaries.md` — Fronteiras acíclicas com `transactions`, `FiscalNotesRoutePage` e `auth`.

## Regras de Fronteira e Invariantes

- **Hierarquia fixa em 2 níveis (`parentId: string | null`):** apenas categorias raiz (`parentId === null`), ativas (`!isArchived`), gerenciáveis (`canManageCategory`) e do mesmo `type` podem receber subcategorias (`canCreateSubcategory`). Subcategorias nunca podem ter filhas e raízes com subcategorias vinculadas (ativas ou arquivadas) não podem ser rebaixadas (`CATEGORY_HIERARCHY_DEPTH_EXCEEDED`).
- **Categorias do sistema são imutáveis:** respeite `canManageCategory(category)`, `canCreateSubcategory(category)` e `canRestoreSubcategory(category, parent)`. Nunca habilite criação de subcategoria, edição, promoção, arquivamento ou exclusão em categorias de sistema ou técnicas.
- **Herança visual (`colorToken` / `iconKey` `null`) e `includeInReports`:** em subcategorias, `null` representa herança dinâmica da Categoria Pai resolvida por `resolveCategoryColorOption` e `resolveCategoryIconOption`; valores preenchidos sobrescrevem apenas o atributo correspondente. Ao criar subcategoria, `includeInReports` inicia com `parent.includeInReports` e permanece editável individualmente.
- **Tipo imutável e escopo de unicidade:** `PATCH /categories/:id` não altera `type`; subcategorias sempre herdam o `type` da Pai (`CATEGORY_PARENT_TYPE_MISMATCH`). Nomes são únicos por `(userId, type, parentId)` — seletores `Command` devem sempre usar identificador único no `value` para desambiguar nomes repetidos sob pais diferentes.
- **Sem cascata no ciclo de vida:**
  - Não arquive Categoria Pai com subcategorias ativas (`CATEGORY_HAS_ACTIVE_SUBCATEGORIES`).
  - Não restaure subcategoria enquanto sua Categoria Pai estiver arquivada (`CATEGORY_PARENT_ARCHIVED`).
  - Não exclua (nem abra merge para) Categoria Pai com subcategorias vinculadas ativas ou arquivadas (`CATEGORY_HAS_SUBCATEGORIES`).
- **Exclusão segura com merge e invalidação cross-module:** `DELETE /categories/:id` que retorna `CATEGORY_HAS_TRANSACTIONS` deve transicionar para `POST /categories/:id/delete-with-merge` usando `CategoryHierarchyCommand` inline e query lazy (`enabled: isMergeOpen`), aceitando raízes e subcategorias ativas gerenciáveis do mesmo `type` (incluindo o próprio Pai da subcategoria). Em sucesso, `useDeleteCategoryWithMerge` invalida `CATEGORY_QUERY_KEYS.categories` **e** o prefixo literal `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions` (`['transactions']`) sem importar de `src/features/transactions/`.
- **API pública estrita (`src/features/categories/index.ts`):** todo consumo cross-feature (`transactions`, `FiscalNotesRoutePage`) deve passar exclusivamente por `@/features/categories` (`useCategories`, `CategoryCombobox`, `CategoryHierarchyCommand`, `CategoryVisualBadge`, tipos `Category*` e utilitários de árvore/lookup/herança visual).
- **Fallback resiliente de metadados:** falhas em `GET /categories/metadata` não podem bloquear o formulário nem a resolução de herança visual; mantenha o fallback local (`CATEGORY_ICON_OPTIONS` / `CATEGORY_COLOR_OPTIONS`) e aliases legados (`LEGACY_CATEGORY_COLOR_ALIASES`).
- **Superfícies de erro:** erros de listagem, formulário (`parentId` incluído em `applyApiFieldErrors`), exclusão e merge usam `ApiErrorAlert` inline; falhas de ações rápidas de linha (`Arquivar`, `Restaurar`, `Tornar principal`) usam `showApiErrorToast`. Todos os 6 códigos de hierarquia (`CATEGORY_PARENT_NOT_FOUND`, `CATEGORY_PARENT_ARCHIVED`, `CATEGORY_PARENT_TYPE_MISMATCH`, `CATEGORY_HIERARCHY_DEPTH_EXCEEDED`, `CATEGORY_HAS_ACTIVE_SUBCATEGORIES`, `CATEGORY_HAS_SUBCATEGORIES`) estão mapeados em `src/shared/errors/`.
- **Sincronização documental:** qualquer mudança em fluxos, endpoints, códigos de erro, metadados, API pública ou invariantes exige atualização de `docs/categories/` e deste `AGENTS.md` na mesma entrega.
