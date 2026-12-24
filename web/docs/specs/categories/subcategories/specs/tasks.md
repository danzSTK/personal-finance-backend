---
area: categories
feature: subcategories
type: spec-tasks
status: current
last_reviewed: 2026-12-04
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks — Subcategorias em 2 Níveis e Consumo Hierárquico

> **Regra de execução:** iniciar implementação somente após revisão/aprovação desta spec (`requirements.md`, `design.md`, `tasks.md`, `decisions.md`). Atualizar o status dos itens conforme cada etapa for concluída.

## Fase 1 — Contratos, Erros, Utilitários e API Pública de `categories`

- [x] 1. Registrar os 6 novos códigos de erro de subcategorias em `src/shared/errors/apiErrorCodes.ts` e mapear título, descrição acionável em PT-BR e `recovery` em `src/shared/errors/resolveApiError.ts` (+ testes unitários em `src/shared/errors/`).
- [x] 2. Atualizar tipos em `src/features/categories/types/category.types.ts` (`parentId`, `CategoryTreeItem`, `CategoryListResponse`, `GetCategoryResponse`, `CreateCategoryDto`, `UpdateCategoryDto`) e `src/features/categories/types/category-ui.types.ts` (`initialParent`, `parent`, `hasKnownChildren`), além de incluir `parentId` em `src/features/categories/schemas/category.schema.ts` e `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES` em `src/features/categories/constants/category.constants.ts`.
- [x] 3. Implementar utilitários de árvore, herança visual e filtro de arquivadas em `src/features/categories/utils/category.utils.ts` (`normalizeCategoryTree`, `flattenCategoryTree`, `buildCategoryLookup`, `resolveCategoryColorOption`, `resolveCategoryIconOption`, `formatCategoryHierarchyLabel`, `filterCategoryTreeForManagementView`, `filterActiveCategoryTree`, `canCreateSubcategory`, `canRestoreSubcategory`) com testes unitários em `src/features/categories/utils/category.utils.test.ts`.
- [x] 4. Atualizar `src/features/categories/api/queries.ts` (suporte a `options.enabled` em `useCategories`, retorno em árvore e `includeArchived` opcional em `useCategory`) e `src/features/categories/api/mutations.ts` (mensagens contextuais para subcategoria, ação `usePromoteCategory` ou promoção via `PATCH { parentId: null }`, e invalidação de `['transactions']` em `useDeleteCategoryWithMerge` — fecha `DT-05`).

## Fase 2 — Componentes Reutilizáveis (`Command` Combobox + Identidade Visual) e `index.ts`

- [x] 5. Criar `src/features/categories/components/molecules/CategoryVisualBadge.tsx`, `CategoryHierarchyCommand.tsx` (lista pesquisável `cmdk` com indentação hierárquica, guia visual, herança de cor/ícone e desambiguação de nomes repetidos) e `CategoryCombobox.tsx` (`Popover` `modal={false}` + `CategoryHierarchyCommand`).
- [x] 6. Criar `src/features/categories/index.ts` (`DT-03`) exportando exclusivamente a API pública do módulo (`Category`, `CategoryTreeItem`, `CategoryListResponse`, tipos de domínio, `useCategories`, utilitários de árvore/herança visual, `CategoryVisualBadge`, `CategoryHierarchyCommand`, `CategoryCombobox`).

## Fase 3 — Tela `/categories` (Árvore, Formulário e Ciclo de Vida)

- [x] 7. Evoluir `src/features/categories/components/organisms/CategoriesTable.tsx` para tree-table expansível no desktop e cards com `Collapsible` interno (sem cards aninhados) no mobile, incluindo pill de contagem, linhas filhas indentadas com herança visual, botão discreto `+ Subcategoria`, e `CategoryActionsMenu` com `Nova subcategoria`, `Tornar principal` e proteção preventiva para bloqueios hierárquicos.
- [x] 8. Evoluir `src/features/categories/components/organisms/CategoryFormSheet.tsx` com seletor pesquisável `Categoria pai` (`rootsOnly`), criação pré-vinculada com herança de `includeInReports`, modo `Herdar da categoria pai` (`null`) vs sobrescrita para Cor e Ícone, bloqueio explicativo ao editar raiz com filhas e mapeamento `parentId` em `applyApiFieldErrors`.
- [x] 9. Evoluir `src/features/categories/components/organisms/CategoryDeleteDialogs.tsx` para: condicionar a query de destinos a `enabled: isMergeOpen`, avisar/bloquear exclusão de raiz com filhas visíveis, manter `CATEGORY_HAS_SUBCATEGORIES` no `AlertDialog` sem transicionar para merge, e usar `CategoryHierarchyCommand` inline no `Dialog` de merge permitindo raízes e subcategorias ativas (incluindo o próprio Pai).
- [x] 10. Atualizar `src/features/categories/components/pages/CategoriesPage.tsx` para gerenciar `expandedIds`, auto-expandir na busca, suportar raízes ativas com filhas arquivadas na visão `Arquivadas`, expandir o Pai após criar subcategoria e conectar a ação rápida `Tornar principal`.
- [x] 11. Escrever/atualizar testes do módulo `categories`: `CategoryFormSheet.test.tsx`, `CategoriesTable.test.tsx`, `CategoryDeleteDialogs.test.tsx` e `CategoriesPage.test.tsx`.

## Fase 4 — Consumidores Cross-Feature (`transactions` e `FiscalNotesRoutePage`)

- [x] 12. Atualizar contratos e URL state de transações: adicionar `includeSubcategories?: boolean` em `src/features/transactions/types/transaction.types.ts`, `transaction-ui.types.ts` e `src/features/transactions/utils/transactionUrl.utils.ts` (+ testes em `transactionUrl.utils.test.ts`).
- [x] 13. Refatorar `src/features/transactions/components/molecules/TransactionCategorySelect.tsx` para usar `CategoryCombobox` (`@/features/categories`) com busca e indentação hierárquica, atualizando `CategorySelectLabel` para `Pai › Filha` + herança visual (+ testes em `TransactionCategorySelect.test.tsx`).
- [x] 14. Atualizar `src/features/transactions/components/organisms/TransactionFiltersSheet.tsx` para usar `CategoryCombobox` com `"Todas as categorias"` e exibir o toggle **`Incluir subcategorias`** exclusivamente quando uma Categoria Pai estiver selecionada (+ testes em `TransactionFiltersSheet.test.tsx`).
- [x] 15. Atualizar `src/features/transactions/utils/transaction.utils.ts`, `TransactionsTable.tsx`, `TransactionDetailsSheet.tsx`, `TransactionFormSheet.tsx` e `TransactionsPage.tsx` para: consumir `@/features/categories`, buscar árvore com `includeArchived: true` para lookup completo (exibindo `Pai › Subcategoria` e herança visual inclusive para subcategorias arquivadas), filtrar árvores ativas para seletores/`fiscalNoteCategories` e enviar `includeSubcategories` em `useTransactions`.
- [x] 16. Atualizar `src/app/pages/FiscalNotesRoutePage.tsx` para consumir `@/features/categories`, repassar árvore ativa ao `TransactionCategorySelect` e achatar raízes + subcategorias ativas em `fiscalNoteCategories` para `FiscalNoteReaderSheet`.
- [x] 17. Atualizar e criar testes dos consumidores: `TransactionsTable.test.tsx`, `TransactionDetailsSheet.test.tsx`, `TransactionFormSheet.test.tsx` e cobertura de integração para `FiscalNotesRoutePage` com subcategorias.

## Fase 5 — Verificação Final e Documentação Viva

- [x] 18. Executar `npm run lint`, `npm test` e `npm run build` garantindo zero erros e zero warnings.
- [x] 19. Sincronizar documentação modular viva via skill `modular-documentation`: `docs/categories/{README.md,concepts/,flows/,components/,reference/,decisions/}`, `src/features/categories/AGENTS.md`, `docs/transactions/{flows/list-filter-and-kpis.md,reference/api-and-contracts.md}`, `src/features/transactions/AGENTS.md`, `docs/architecture/module-boundaries.md` e atualizar `status: current` nos arquivos da spec após aprovação/conclusão.
