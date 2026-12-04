---
area: categories
type: spec-tasks
status: current
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks — Subcategorias em 2 Níveis (N1)

## Wave 1 — Banco de Dados, Domínio e Erros (`categories`)

- [x] 1. Criar migration única de Expand `AddCategorySubcategories` em `api/src/database/migrations/` (coluna `parent_id`, `CHK_categories_parent_not_self`, `FK_categories_parent` com `ON DELETE NO ACTION`, `idx_categories_parent_user` em `(parent_id, user_id)`, recriação de `UQ_categories_user_type_name_not_archived` com `NULLS NOT DISTINCT`, função `validate_category_hierarchy()` e trigger `trg_categories_validate_hierarchy`, além de `down()` protegido por gates explícitos).
- [x] 2. Atualizar `CategoryOrmEntity` (`api/src/modules/categories/infrastructure/persistence/model/category.entity.ts`) e `CategoryMapper` (`api/src/modules/categories/infrastructure/mappers/category.mapper.ts`) para mapear `parent_id` / `parentId`, constraints, índice parcial e self-relation.
- [x] 3. Evoluir entidade de domínio `Category` e `CategoryFactory` com `parentId`, `isRoot`, `isSubcategory`, `changeParentId` e validações de invariantes de domínio (incluindo unit tests).
- [x] 4. Criar os novos erros de aplicação em `api/src/modules/categories/application/errors/` (`CategoryErrorCodes`, `CategoryParentNotFoundError`, `CategoryParentArchivedError`, `CategoryParentTypeMismatchError`, `CategoryHierarchyDepthExceededError`, `CategoryHasActiveSubcategoriesError`, `CategoryHasSubcategoriesError`) e mapear seus códigos em `AppExceptionFilter` (com unit tests).

## Wave 2 — Repositórios, Locks Transacionais e Cache Redis v2 (`categories`)

- [x] 5. Atualizar `CacheKeys.categories` em `api/src/common/utils/cache-keys.factory.ts` para namespace `categories:v2:*`.
- [x] 6. Evoluir `ICategoryRepository`, `CategoryRepository` e `CachedCategoryRepository`:
  - locks `findByIdAndUserIdForUpdate` e `findByIdsAndUserIdForUpdate` (ordenado por `id ASC`);
  - consultas `listChildrenByParentId`, `findSubcategoryIdsByParentId`, `hasActiveChildren`, `hasAnyChildren`;
  - unicidade por escopo do pai (`existsActiveByNameAndScope` / `findActiveByNameAndScope`);
  - `listManagementCategories` retornando raízes paginadas com `children[]` (2 queries + regra de `search` e `includeArchived`);
  - `CachedCategory` com `parentId`, sem `cache.set` dentro de `options.manager`, e método `invalidateUserCache(userId, extraCategoryIds?)` para invalidação pós-commit;
  - unit tests de `CategoryRepository` e `CachedCategoryRepository`.

## Wave 3 — Use Cases e Camada HTTP (`categories`)

- [x] 7. Evoluir os use cases de escrita de `categories` com transação, locks `FOR UPDATE` determinísticos e invalidação pós-commit:
  - `CreateCategoryUseCase` (herança de `type` quando omitido com `parentId`, validação de divergência de `type`, herança default de `includeInReports`, validação do pai);
  - `UpdateCategoryUseCase` (mover, promover com `parentId: null`, rebaixar raiz somente sem filhas ativas/arquivadas, unicidade no novo escopo);
  - `ArchiveCategoryUseCase` (bloquear pai com filhas ativas);
  - `UnarchiveCategoryUseCase` (bloquear subcategoria com pai arquivado + unicidade no escopo do pai);
  - `DeleteCategoryUseCase` (bloquear pai com qualquer filha ativa/arquivada);
  - `DeleteCategoryWithMergeUseCase` (bloquear pai com qualquer filha; permitir merge de subcategoria para qualquer destino compatível inclusive o próprio pai);
  - `ProvisionDefaultCategoriesUseCase` (adaptar chamada de unicidade para `parentId = null`).
- [x] 8. Evoluir use cases de leitura de `categories`:
  - `ListCategoriesUseCase` (árvore agrupada paginada por raízes);
  - `GetCategoryUseCase` (retornar `children[]` quando raiz, respeitando `includeArchived` e regra de raiz arquivada; omitir `children` quando subcategoria).
- [x] 9. Atualizar DTOs e `CategoriesController` (incluindo Swagger/OpenAPI):
  - `CreateCategoryDto` (`parentId`, `type` opcional quando `parentId` presente);
  - `UpdateCategoryDto` (`parentId`);
  - `GetCategoryQueryDto` (`includeArchived`);
  - `CategoryBaseResponseDto`, `CategoryResponseDto` (`object: 'category.item'`), `CategoryTreeItemResponseDto` (`object: 'category.tree_item'`), `GetCategoryResponseDto` (`CategoryTreeItemResponseDto | CategoryResponseDto`), `ListCategoriesResponseDto` (`object: 'category.list'`);
  - atualizar/criar testes unitários de todos os use cases, DTOs e controller.

## Wave 4 — Filtro Hierárquico em `transactions`

- [x] 10. Evoluir `ListTransactionsQueryDto`, `TransactionsController`, `ListTransactionsUseCase`, `ITransactionRepository` e `TransactionRepository`:
  - adicionar `includeSubcategories` (boolean opcional, default `true`; ignorado quando `categoryId` ausente);
  - resolver `[categoryId, ...subcategoryIds]` via `CategoryHierarchyQueryPort.findSubcategoryIdsByParentId` (exposto por `CategoriesCoreModule` via `CategoryHierarchyQueryAdapter`, incluindo subcategorias arquivadas);
  - aplicar `transaction.category_id IN (:...categoryIds)` na listagem e nos resumos (`getTypeSummary` e `getGroupedSummary`);
  - atualizar/criar testes unitários do módulo `transactions`.

## Wave 5 — Testes E2E, Integração Real (PostgreSQL 16 + Redis 7) e Documentação Viva

- [x] 11. Criar suíte E2E `api/test/categories-subcategories.e2e-spec.ts` cobrindo contratos HTTP de `categories` e `GET /transactions` (sem Docker) e documentar em `docs/tests/e2e/categories-subcategories.md` + `docs/tests/e2e/README.md`.
- [x] 12. Criar suíte de integração `api/test/categories-subcategories-postgres-redis.integration-spec.ts` validando migration `up -> down -> up`, compatibilidade N/N+1, trigger PostgreSQL contra SQL direto, `ON DELETE NO ACTION` com cascade de `users`, concorrência real, queries de árvore/busca, filtro hierárquico de transações e cache Redis `v2` (incluindo rollback); documentar em `docs/tests/integration/categories-subcategories-postgres-redis.md` + `docs/tests/integration/README.md`.
- [x] 13. Atualizar documentação viva do repositório:
  - `docs/database/schema.md`;
  - `docs/categories/decisions/categories.md` e `docs/categories/decisions/subcategories.md` (consolidando as 18 decisões do Notion + `ON DELETE NO ACTION`) + `docs/categories/README.md`;
  - `docs/integrations/categories/*.md` e `docs/integrations/transactions/list-transactions.md`;
  - `docs/specs/README.md` e status final desta Spec.

## Validação Final (Orquestrador)

- [x] 14. Executar paridade completa de CI local (`format:check`, `email-templates:validate`, `lint:check`, `typecheck`, `build`, `test`, `test:e2e`, `test:integration`).
- [x] 15. Executar revisões (`danfy-review`, `database-review`, `security-review`).
- [x] 16. Subir API real localmente, aplicar migrations no PostgreSQL local e validar endpoints ponta a ponta como cliente autenticado (incluindo verificação de banco, Redis e Zero-PII nos logs).
