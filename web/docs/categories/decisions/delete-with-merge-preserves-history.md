---
area: categories
type: decision
status: current
decision-id: DEC-002
decision-status: accepted
last_reviewed: 2026-12-04
related:
  - ../README.md
  - ../flows/manage-category-lifecycle.md
  - ../reference/api-and-contracts.md
  - ./two-level-subcategories-and-command-combobox.md
---

# Exclusão com transações vinculadas transiciona para merge guiado

## Problema

Excluir uma categoria ou subcategoria já associada a lançamentos quebraria a integridade histórica das transações ou obrigaria o usuário a recategorizar lançamentos manualmente antes de conseguir remover a categoria.

## Decisão

Tentar inicialmente `DELETE /categories/:id` após confirmação e, ao receber o código estável `CATEGORY_HAS_TRANSACTIONS`, transicionar automaticamente o `CategoryDeleteDialogs` do `AlertDialog` de confirmação para o `Dialog` de merge (`POST /categories/:id/delete-with-merge`), restringindo as opções de destino a categorias ativas, gerenciáveis e do mesmo `type` — aceitando tanto **Categorias Pai** quanto **Subcategorias** (incluindo o próprio Pai quando a origem for subcategoria) em um `CategoryHierarchyCommand` inline pesquisável carregado sob demanda (`enabled: isMergeOpen`). Categorias raiz que ainda possuem subcategorias (`CATEGORY_HAS_SUBCATEGORIES`) permanecem bloqueadas no `AlertDialog` sem transicionar para merge.

## Consequência

- Trata o conflito `409 CATEGORY_HAS_TRANSACTIONS` como um fluxo guiado de produto, e não como erro técnico bloqueante.
- Preserva o histórico financeiro migrando transações no backend de forma atômica, inclusive permitindo consolidar uma subcategoria de volta na sua Categoria Pai.
- `useDeleteCategoryWithMerge` invalida tanto `CATEGORY_QUERY_KEYS.categories` (`['categories']`) quanto `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions` (`['transactions']`), mantendo a listagem de transações sincronizada sem violar a fronteira acíclica `transactions -> categories`.
