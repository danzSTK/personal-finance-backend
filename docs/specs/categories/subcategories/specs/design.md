---
area: categories
type: spec-design
status: current
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../database/schema.md
  - ../../../../database/migration-rollout.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../categories/decisions/categories.md
---

# Design — Subcategorias em 2 Níveis (N1)

## Arquitetura e Camadas Afetadas

A solução segue o padrão DDD + Clean Architecture já adotado no repositório, tocando os módulos `categories` e `transactions`, além da camada comum de erros/cache e persistência PostgreSQL:

| Camada / Módulo | Arquivos / Componentes Principais | Responsabilidade |
| --- | --- | --- |
| **Database (PostgreSQL)** | Nova migration `AddCategorySubcategories`, `CategoryOrmEntity`, `docs/database/schema.md` | Coluna `parent_id`, `CHECK`, `FK_categories_parent` (`ON DELETE NO ACTION`), índice `idx_categories_parent_user` (`(parent_id, user_id)`), recriação de `UQ_categories_user_type_name_not_archived` com `NULLS NOT DISTINCT`, função/trigger `validate_category_hierarchy()` e gate explícito no `down()`. |
| **Categories — Domain** | `Category`, `CategoryFactory`, `ICategoryRepository` | Propriedade `parentId: string | null`, getters `isRoot` / `isSubcategory`, método `changeParentId(parentId)`, validação de auto-referência e bloqueio de pai em categorias técnicas/sistêmicas. |
| **Categories — Application** | `CategoryErrorCodes`, errors (`CategoryParentNotFoundError`, `CategoryParentArchivedError`, `CategoryParentTypeMismatchError`, `CategoryHierarchyDepthExceededError`, `CategoryHasActiveSubcategoriesError`, `CategoryHasSubcategoriesError`), porta pública `CategoryHierarchyQueryPort`, todos os use cases de mutação + `GetCategoryUseCase` + `ListCategoriesUseCase` + `ProvisionDefaultCategoriesUseCase` | Orquestração transacional com lock `FOR UPDATE` ordenado por UUID, regras de herança/lifecycle, validação de escopo de unicidade, montagem de árvore e contrato público para leitura de subcategorias. |
| **Categories — Infrastructure** | `CategoryMapper`, `CategoryRepository`, `CachedCategoryRepository`, `CategoryHierarchyQueryAdapter`, `CacheKeys` | Mapeamento de `parent_id`, queries de árvore e lock, adapter público da porta de hierarquia, versionamento `categories:v2:*`, leitura de filhos e invalidação pós-commit. |
| **Categories — Presentation** | `CreateCategoryDto`, `UpdateCategoryDto`, `GetCategoryQueryDto`, `CategoryBaseResponseDto`, `CategoryResponseDto`, `CategoryTreeItemResponseDto`, `GetCategoryResponseDto`, `ListCategoriesResponseDto`, `CategoriesController` | Contrato HTTP com discriminadores `object` (`category.item`, `category.tree_item`, `category.list`), validação de entrada (`type` condicional em `POST`), documentação OpenAPI/Swagger (`oneOf` em `GET /categories/:id`). |
| **Transactions — Application / Presentation / Infrastructure** | `ListTransactionsQueryDto`, `ListTransactionsUseCase`, `ITransactionRepository`, `TransactionRepository`, `TransactionsController` | Parâmetro `includeSubcategories` (default `true`), resolução de `[categoryId, ...childIds]` via `CategoryHierarchyQueryPort` e filtro `IN (:...categoryIds)`. |
| **Common / Platform** | `AppExceptionFilter`, `CacheKeys` | Mapeamento HTTP dos novos códigos `PlatformErrors` e chaves Redis `categories:v2:*`. |

## Dependências entre Módulos (Module Boundaries)

O grafo permanece estritamente acíclico, respeitando `docs/architecture/module-boundaries.md`:

```text
TransactionsModule ──▶ CategoriesModule (CategoriesCoreModule)
```

- **Sem `JOIN categories` em `TransactionRepository` e sem injetar `ICategoryRepository` em `transactions`:** para não ampliar a dívida técnica `DT-01`/`DT-02` e manter os queries de `transactions` desacoplados da tabela `categories`, `CategoriesCoreModule` expõe a porta pública `CategoryHierarchyQueryPort` (implementada por `CategoryHierarchyQueryAdapter`), e a resolução hierárquica acontece em `ListTransactionsUseCase`:
  - Quando `input.categoryId` é informado e `input.includeSubcategories !== false`, `ListTransactionsUseCase` consulta `categoryHierarchyQueryPort.findSubcategoryIdsByParentId(input.categoryId, input.userId)` (que retorna todas as subcategorias daquele pai para aquele `userId`, **inclusive arquivadas**).
  - O use case passa `categoryIds: [input.categoryId, ...subcategoryIds]` para `ITransactionRepository.list(...)`.
  - `TransactionRepository.applyListFilters(...)` filtra `transaction.category_id IN (:...categoryIds)` tanto na query de listagem quanto nas agregações de `getTypeSummary` e `getGroupedSummary`, aproveitando diretamente o índice parcial já existente `idx_transactions_category_date (user_id, category_id, date DESC) WHERE deleted_at IS NULL`.
  - **Segurança multi-tenant:** como `findSubcategoryIdsByParentId` filtra estritamente por `user_id = :userId AND parent_id = :parentId`, se `categoryId` for de outro usuário ou inexistente, nenhuma subcategoria é retornada e `transactions` filtra apenas `user_id = :userId AND category_id IN (:categoryId)` (resultado vazio).

## Modelo de Domínio (`Category`)

### Alterações em `CategoryProps` e `CreateCategoryProps`

- `CategoryProps` adiciona: `parentId: string | null`.
- `CreateCategoryProps` adiciona: `parentId?: string | null` (default `null`).
- `Category` expõe:
  - `get parentId(): string | null`
  - `get isRoot(): boolean` (`this.props.parentId === null`)
  - `get isSubcategory(): boolean` (`this.props.parentId !== null`)
  - `changeParentId(parentId: string | null): void`:
    - exige `this.isEditable` (senão lança `CategoryNotManageableError`);
    - se `parentId === this.id`, lança `InvalidCategoryError('Category cannot be its own parent.')`;
    - atualiza `this.props.parentId = parentId` e `this.props.updatedAt = new Date()`.
- `Category.create(...)`:
  - se `props.parentId` for informado (`!== null && !== undefined`):
    - rejeita se `props.parentId === id` (`InvalidCategoryError`);
    - rejeita se `props.isSystem === true` ou `Category.isTechnicalType(props.type)` (`InvalidCategoryError`).
- `CategoryFactory.createManualCategory(...)`:
  - recebe `parentId?: string | null` e repassa para `Category.create(...)`.
- `CategoryFactory.createFromDefaultTemplate(...)`:
  - sempre cria com `parentId: null`.

## Schema PostgreSQL e Migration (Expand N/N+1)

### Alterações na tabela `categories`

1. **Nova coluna:**
   - `parent_id uuid NULL`
2. **Nova constraint CHECK:**
   - `CHK_categories_parent_not_self`: `CHECK ("parent_id" IS NULL OR "parent_id" <> "id")`
3. **Nova Foreign Key (self-referencing):**
   - `FK_categories_parent`: `FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE NO ACTION`
   - *Justificativa crítica (`ON DELETE NO ACTION` vs. `ON DELETE RESTRICT`):* `categories.user_id` possui `FK_categories_user` com `ON DELETE CASCADE`. No PostgreSQL, `ON DELETE RESTRICT` valida imediatamente linha a linha e aborta `DELETE FROM users` com erro `23503` caso o cascade apague a linha Pai antes da Filha. Já `ON DELETE NO ACTION` valida ao final do statement: **bloqueia com `23503` exatamente igual** qualquer `DELETE FROM categories WHERE id = <pai>` que tenha filhas, mas permite que `DELETE FROM users` remova Pai e Filhas juntos no mesmo statement.
4. **Novo índice parcial auxiliar:**
   - `idx_categories_parent_user`: `CREATE INDEX "idx_categories_parent_user" ON "categories" ("parent_id", "user_id") WHERE "parent_id" IS NOT NULL`
   - Com `parent_id` como coluna líder, atende tanto consultas da FK `FK_categories_parent` e da trigger `validate_category_hierarchy()` (`WHERE parent_id = ...`) quanto carregamentos/checagens por `(parent_id, user_id)` (`GET /categories`, `GET /categories/:id`, `hasActiveChildren`, `hasAnyChildren`, `GET /transactions`).
5. **Índice único parcial (mesmo nome preservado):**
   - `DROP INDEX IF EXISTS "UQ_categories_user_type_name_not_archived";`
   - ```sql
     CREATE UNIQUE INDEX "UQ_categories_user_type_name_not_archived"
     ON "categories" ("user_id", "type", "parent_id", "name")
     NULLS NOT DISTINCT
     WHERE "is_archived" = false;
     ```
   - Preservando exatamente o nome `UQ_categories_user_type_name_not_archived`, os 4 use cases de **Code N** que inspecionam `constraint === 'UQ_categories_user_type_name_not_archived'` continuam traduzindo `23505` em `409 Conflict` durante deploy e rollback.
6. **Função e Trigger de integridade hierárquica (`validate_category_hierarchy()` / `trg_categories_validate_hierarchy`):**
   - Dispara em `BEFORE INSERT OR UPDATE OF parent_id, user_id, type, is_system, is_archived ON "categories" FOR EACH ROW`.
   - Não executa em updates comuns de `display_name`, `description`, `color_token`, `icon_key`, `sort_order` ou `include_in_reports`.
   - Leva intencionalmente a trava de arquivamento pai/filha para o banco (defense-in-depth + proteção durante janela de rollback para Code `N`, cujo `ArchiveCategoryUseCase` desconhece subcategorias).
   - Valida:
     1. Se `NEW.parent_id IS NOT NULL`:
        - `NEW.is_system = false` e `NEW.type NOT IN ('TRANSFER', 'ADJUSTMENT')`;
        - carrega o pai com `SELECT id, user_id, type, is_system, parent_id, is_archived FROM categories WHERE id = NEW.parent_id FOR SHARE` (serializando concorrência contra `UPDATE` no pai mesmo via SQL direto);
        - exige `v_parent.user_id = NEW.user_id`;
        - exige `v_parent.type = NEW.type`;
        - exige `v_parent.is_system = false` e `v_parent.type NOT IN ('TRANSFER', 'ADJUSTMENT')`;
        - exige `v_parent.parent_id IS NULL` (profundidade máxima = 1 abaixo da raiz);
        - se `NEW.is_archived = false`, exige `v_parent.is_archived = false` (impede criar ou reativar subcategoria ativa sob pai arquivado);
        - em `UPDATE`, exige `NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = NEW.id)` (impede rebaixar raiz com filhas).
     2. Em `UPDATE`, se `NEW.user_id`, `NEW.type` ou `NEW.is_system` mudarem:
        - exige `NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = NEW.id)` (impede corromper filhas já existentes).
     3. Em `UPDATE`, se `NEW.is_archived = true` e `OLD.is_archived IS DISTINCT FROM NEW.is_archived`:
        - exige `NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = NEW.id AND is_archived = false)` (impede arquivar pai com subcategoria ativa).

### Análise de Rollout N/N+1 (`docs/database/migration-rollout.md`)

Classificação: **Expand definitiva** (não requer migration de Contract posterior).

| Pergunta | Resposta | Motivo / Ordem |
| --- | --- | --- |
| Code N funciona antes da migration? | **Sim** | Comportamento baseline atual. |
| Code N funciona depois da migration? | **Sim** | `parent_id` nasce `NULL`; Code N ignora a coluna e grava `parent_id = NULL`; `UQ_categories_user_type_name_not_archived` mantém nome e regra idêntica para raízes (`NULLS NOT DISTINCT`). |
| Code N+1 funciona antes da migration? | **Não** | `CategoryOrmEntity` seleciona e persiste `parent_id`; o deploy deve executar a migration antes de ativar Code N+1 (ordem padrão do pipeline). |
| Code N+1 funciona depois da migration? | **Sim** | Estado alvo da entrega. |

- **Lock na migration:** a migration roda dentro da transação padrão do TypeORM. A tabela `categories` possui baixa cardinalidade por usuário; `ADD COLUMN parent_id uuid NULL` é metadata-only no PostgreSQL 16, e `DROP INDEX` + `CREATE UNIQUE INDEX` dentro da mesma transação mantém atomicidade para que nenhuma consulta concorrente de Code N observe o índice ausente.
- **`down()` da migration (com gate explícito de segurança):**
  - Antes de executar qualquer `DROP`, valida:
    1. se existe qualquer registro com `parent_id IS NOT NULL` — caso exista, falha imediatamente com erro explícito orientando promover/remover subcategorias (ou manter o schema expandido em produção);
    2. se existem duplicatas ativas (`is_archived = false`) em `(user_id, type, name)` — caso existam, falha imediatamente antes de tentar recriar o índice único legado (evitando erro PostgreSQL `23505` no meio do downgrade após ter removido trigger/função/índices).
  - Passando os gates, remove trigger, function, `idx_categories_parent_user`, recria `UQ_categories_user_type_name_not_archived` em `(user_id, type, name) WHERE is_archived = false`, remove `FK_categories_parent`, `CHK_categories_parent_not_self` e coluna `parent_id`.
- **Sincronização do `CategoryOrmEntity`:** adicionar `@Column('uuid', { nullable: true }) parent_id: string | null`, relações self-referencing `@ManyToOne` (`FK_categories_parent`, `onDelete: 'NO ACTION'`) / `@OneToMany`, `@Check('CHK_categories_parent_not_self', ...)` e `@Index('idx_categories_parent_user', ['parent_id', 'user_id'], { where: 'parent_id IS NOT NULL' })` e atualizar `@Index('UQ_categories_user_type_name_not_archived', ['user_id', 'type', 'parent_id', 'name'], { unique: true, where: 'is_archived = false' })` (documentando em comentário que `NULLS NOT DISTINCT` é garantido pela migration SQL).

## Concorrência, Transações e Cache Redis

### Estratégia de Locks (`FOR UPDATE`)

Para eliminar race conditions e deadlocks em operações simultâneas sobre a hierarquia:

| Use Case | Transação | Locks `FOR UPDATE` | Validações sob Lock |
| --- | :---: | --- | --- |
| `CreateCategoryUseCase` (com `parentId`) | Sim | `parentId` | Pai existe/gerenciável, ativo, raiz, `type` compatível, unicidade no escopo `(userId, type, parentId, name)`. |
| `CreateCategoryUseCase` (raiz) | Não obrigatória (ou simples) | Nenhum | Unicidade no escopo `(userId, type, null, name)` + catch `23505`. |
| `UpdateCategoryUseCase` | Sim | `[categoryId]` ou `[categoryId, patch.parentId]` ordenados por `id ASC` | Categoria editável; se mudar `parentId`, valida novo pai (ativo, raiz, gerenciável, mesmo `type`) e ausência de filhas se rebaixando raiz; checa unicidade se `name` ou `parentId` mudou. |
| `ArchiveCategoryUseCase` | Sim | `[categoryId]` | Categoria gerenciável; se raiz e não arquivada, valida `!hasActiveChildren`. |
| `UnarchiveCategoryUseCase` | Sim | Se raiz: `[categoryId]`; se subcategoria: `[categoryId, parentId]` ordenados por `id ASC` (descobre `parentId` e adquire lock ordenado antes de validar/salvar) | Categoria gerenciável; se subcategoria, valida pai ativo; checa unicidade no escopo `(userId, type, parentId, name)`. |
| `DeleteCategoryUseCase` | Sim | `[categoryId]` | Categoria gerenciável; se raiz, valida `!hasAnyChildren`; valida `!hasTransactions`. |
| `DeleteCategoryWithMergeUseCase` | Sim | `[categoryId, targetCategoryId]` ordenados por `id ASC` | Origem gerenciável; se origem raiz, valida `!hasAnyChildren`; destino ativo, gerenciável e mesmo `type`; move transações + deleta origem. |

### Versionamento e Invalidação de Cache Redis (`CachedCategoryRepository`)

- **Chaves versionadas em `CacheKeys.categories` (leitura e escrita exclusivas do Code N+1):**
  - `byId: (categoryId: string) => \`categories:v2:id:${categoryId}\``
  - `listByUserId: (userId: string, includeArchived = false) => \`categories:v2:list:user:${userId}:archived:${includeArchived ? '1' : '0'}\``
  - `listByUserIdAndType: (userId: string, type: CategoryType, includeArchived = false) => \`categories:v2:list:user:${userId}:type:${type}:archived:${includeArchived ? '1' : '0'}\``
- **Chaves legadas em `CacheKeys.categories.legacy` (exclusivas para invalidação `DEL` durante janela de deploy/rollback):**
  - `byId: (categoryId: string) => \`categories:id:${categoryId}\``
  - `listByUserId: (userId: string, includeArchived = false) => \`categories:list:user:${userId}:archived:${includeArchived ? '1' : '0'}\``
  - `listByUserIdAndType: (userId: string, type: CategoryType, includeArchived = false) => \`categories:list:user:${userId}:type:${type}:archived:${includeArchived ? '1' : '0'}\``
  - O `CachedCategoryRepository` **nunca** escreve (`cache.set`) nem lê (`cache.get`) em `CacheKeys.categories.legacy.*`, garantindo isolamento do payload v2 com `parentId`, mas invalida (`cache.del`) ambos os namespaces (`v2` e `legacy`) em `invalidateUserCache(...)` para impedir que o Code N sirva dados desatualizados ou categorias excluídas em eventual rollback antes do TTL de 5 minutos.
  - **Nota operacional (`N+1 -> N -> N+1`):** mantendo o padrão de `accounts:v2:*` (sem flush de cache no boot de `N+1`), em caso de rollback `N+1 -> N` seguido de re-deploy de `N+1` dentro da janela de TTL de 5 minutos, limpar as chaves `categories:v2:*` no Redis (ou aguardar o TTL expirar) antes de reativar `N+1`.
- **Payload serializado (`CachedCategory`):** adiciona `parentId: string | null`.
- **Unicidade por escopo do pai no cache:**
  - Substituir/evoluir `findActiveByNameAndType` e `existsActiveByNameAndType` para incluir `parentId: string | null`:
    - `findActiveByNameAndScope(userId, type, parentId, name, options)`
    - `existsActiveByNameAndScope(userId, type, parentId, name, excludeCategoryId?, options)`
  - No `CachedCategoryRepository`, filtrar por `category.name === name && category.parentId === parentId`.
- **Segurança transacional do cache (pós-commit):**
  - Quando `save(category, options)` ou `delete(categoryId, userId, options)` forem chamados **com `options.manager`** (dentro de uma transação PostgreSQL):
    - **NÃO** executar `cache.set(...)` nem depender de invalidação pré-commit como fonte de verdade (evita envenenar o Redis caso a transação sofra rollback).
  - Adicionar `invalidateUserCache(userId: string): Promise<void>` no contrato de `ICategoryRepository` (no-op em `CategoryRepository`; invalida `listByUserId`, `listByUserIdAndType` e todas as chaves `byId` do usuário em `CachedCategoryRepository`, incluindo eventuais IDs deletados passados opcionalmente `invalidateUserCache(userId, deletedCategoryIds?)`).
  - Cada use case transacional chama `await this.categoryRepository.invalidateUserCache(userId, ...)` **imediatamente após o commit** de `dataSource.transaction(...)`.
  - Chamadas fora de transação (`!options?.manager`) continuam invalidando/atualizando normalmente no `CachedCategoryRepository`.

## Contrato de Repositório (`ICategoryRepository`)

Novos/evoluídos métodos:
- `findByIdAndUserIdForUpdate(categoryId: string, userId: string, options: Required<IRepositoryOptions>): Promise<Category | null>`
- `findByIdsAndUserIdForUpdate(categoryIds: string[], userId: string, options: Required<IRepositoryOptions>): Promise<Category[]>` (ordena `categoryIds` internamente com `ORDER BY id ASC` e `pessimistic_write`)
- `listManagementCategories(input: ListManagementCategoriesInput, options?: IRepositoryOptions): Promise<ListManagementCategoriesOutput>`
  - `ListManagementCategoriesOutput` retorna `{ items: CategoryTreeItem[]; total: number }` onde `CategoryTreeItem = { category: Category; children: Category[] }`.
- `listChildrenByParentId(parentId: string, userId: string, includeArchived: boolean, options?: IRepositoryOptions): Promise<Category[]>`
- `findSubcategoryIdsByParentId(parentId: string, userId: string, options?: IRepositoryOptions): Promise<string[]>` (retorna IDs de **todas** as subcategorias do pai, ativas e arquivadas, para `GET /transactions`)
- `hasActiveChildren(parentId: string, userId: string, options?: IRepositoryOptions): Promise<boolean>`
- `hasAnyChildren(parentId: string, userId: string, options?: IRepositoryOptions): Promise<boolean>`
- `existsActiveByNameAndScope(userId: string, type: CategoryType, parentId: string | null, name: string, excludeCategoryId?: string, options?: IRepositoryOptions): Promise<boolean>`
- `invalidateUserCache(userId: string, extraCategoryIds?: string[]): Promise<void>`

## Query de Listagem em Árvore (`GET /categories`)

Executada em 2 queries SQL eficientes (sem N+1 e sem dividir pai/filha entre páginas):

1. **Query 1 (Raízes paginadas + `total`):**
   - Seleciona `root` em `categories` onde:
     - `root.user_id = :userId`
     - `root.parent_id IS NULL`
     - `root.is_system = false`
     - `root.type NOT IN ('TRANSFER', 'ADJUSTMENT')`
     - se `!includeArchived`: `root.is_archived = false`
     - se `type`: `root.type = :type`
     - se `search`:
       `(root_matches_search OR EXISTS (SELECT 1 FROM categories child WHERE child.user_id = :userId AND child.parent_id = root.id AND child.is_system = false AND child.type NOT IN ('TRANSFER', 'ADJUSTMENT') [AND child.is_archived = false] AND child_matches_search))`
   - `ORDER BY root.sort_order ASC, root.display_name ASC, root.created_at ASC, root.id ASC`
   - `skip((page - 1) * limit).take(limit).getManyAndCount()`
2. **Query 2 (Filhas das raízes retornadas na página):**
   - Se `roots.length === 0`, retorna `{ items: [], total }`.
   - Busca `child` em `categories` onde:
     - `child.user_id = :userId`
     - `child.parent_id IN (:...rootIds)`
     - `child.is_system = false`
     - `child.type NOT IN ('TRANSFER', 'ADJUSTMENT')`
     - se `!includeArchived`: `child.is_archived = false`
   - `ORDER BY child.sort_order ASC, child.display_name ASC, child.created_at ASC, child.id ASC`
3. **Agrupamento em memória:**
   - Agrupa `children` por `child.parentId`.
   - Se `search` não foi informado: cada raiz recebe todas as suas `children`.
   - Se `search` foi informado:
     - Avalia `matchesSearch(category, search, normalizedSearch)`: `category.displayName.toLowerCase().includes(searchLower) || (normalizedSearch !== null && category.name.includes(normalizedSearch))`.
     - Se `matchesSearch(root)` for `true`: retorna a raiz com **todas** as suas `children` visíveis.
     - Se `matchesSearch(root)` for `false`: retorna a raiz apenas com `children.filter(child => matchesSearch(child))`.

## Contrato HTTP, DTOs e Erros (`PlatformErrors`)

### Novos Erros e Mapeamento no `AppExceptionFilter`

| Erro (Classe) | `code` | HTTP | Quando ocorre |
| --- | --- | :---: | --- |
| `CategoryParentNotFoundError` | `CATEGORY_PARENT_NOT_FOUND` | `404` | `parentId` não encontrado, de outro usuário, técnico ou `isSystem = true`. |
| `CategoryParentArchivedError` | `CATEGORY_PARENT_ARCHIVED` | `409` | Criar/mover subcategoria sob pai arquivado, ou desarquivar subcategoria cujo pai está arquivado. |
| `CategoryParentTypeMismatchError` | `CATEGORY_PARENT_TYPE_MISMATCH` | `409` | `type` informado na criação ou `category.type` no `PATCH` difere de `parent.type`. |
| `CategoryHierarchyDepthExceededError` | `CATEGORY_HIERARCHY_DEPTH_EXCEEDED` | `409` | `parentId` aponta para outra subcategoria (3º nível), ou tentativa de rebaixar categoria raiz que já possui subcategorias (ativas ou arquivadas). |
| `CategoryHasActiveSubcategoriesError` | `CATEGORY_HAS_ACTIVE_SUBCATEGORIES` | `409` | Tentativa de arquivar Categoria Pai que possui ao menos uma subcategoria ativa. |
| `CategoryHasSubcategoriesError` | `CATEGORY_HAS_SUBCATEGORIES` | `409` | Tentativa de `DELETE /categories/:id` ou `POST /categories/:id/delete-with-merge` em Categoria Pai que possui qualquer subcategoria (ativa ou arquivada). |
| `InvalidCategoryError` (existente) | `INVALID_CATEGORY` | `400` | Auto-referência (`parentId === id`) ou invariante de domínio violada. |
| `CategoryNameAlreadyExistsError` (existente) | `CATEGORY_NAME_ALREADY_EXISTS` | `409` | Nome canônico duplicado no escopo `(userId, type, parentId, name)` ativo. |

### DTOs de Entrada e Saída

1. **`CreateCategoryDto` (`POST /categories`):**
   - `parentId?: string | null` (`@IsOptional()`, `@IsUUID()`)
   - `type?: CategoryType` (`@ValidateIf((dto: CreateCategoryDto) => !dto.parentId || dto.type !== undefined)`, `@IsIn([INCOME, EXPENSE, INVESTMENT])`)
   - Demais campos permanecem iguais (`displayName`, `description`, `colorToken`, `iconKey`, `includeInReports`, `sortOrder`).
   - Retorno `201`: `CategoryResponseDto` (inclui `parentId: string | null`, sem `children`).

2. **`UpdateCategoryDto` (`PATCH /categories/:id`):**
   - Adiciona `parentId?: string | null` (`@IsOptional()`, `@IsUUID()`).
   - `undefined` mantém o pai atual; `null` promove para raiz; `<uuid>` move ou rebaixa.
   - Retorno `200`: `CategoryResponseDto` (inclui `parentId: string | null`, sem `children`).

3. **`CategoryBaseResponseDto` e `CategoryResponseDto` (`object: 'category.item'`):**
   - `CategoryBaseResponseDto` concentra os campos comuns da categoria (incluindo `@ApiProperty({ format: 'uuid', nullable: true }) parentId: string | null`), mantendo `colorToken` e `iconKey` crus (`null` quando não sobrescritos).
   - `CategoryResponseDto extends CategoryBaseResponseDto` declara `object: 'category.item'` (`RESPONSE_OBJECT_TYPES.CATEGORY_ITEM`).

4. **`CategoryTreeItemResponseDto extends CategoryBaseResponseDto` (`object: 'category.tree_item'`):**
   - Declara `object: 'category.tree_item'` (`RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM`) e `@ApiProperty({ type: [CategoryResponseDto] }) children: CategoryResponseDto[]`.

5. **`GetCategoryResponseDto` (`CategoryTreeItemResponseDto | CategoryResponseDto` em `GET /categories/:id`):**
   - Documentado no Swagger com `@ApiExtraModels(CategoryTreeItemResponseDto, CategoryResponseDto)` e `oneOf`.
   - Retorna `CategoryTreeItemResponseDto` (`object: 'category.tree_item'` + `children: [...]`) quando a categoria consultada for raiz (`parentId === null`); retorna `CategoryResponseDto` (`object: 'category.item'`, omitindo `children`) quando for subcategoria (`parentId !== null`).
   - `GetCategoryQueryDto` em `GET /categories/:id`: `@IsOptional() @Transform(parseBooleanTransformValue) @IsBoolean() includeArchived?: boolean`.

6. **`ListCategoriesResponseDto` (`GET /categories`):**
   - `object: 'category.list'` (`RESPONSE_OBJECT_TYPES.CATEGORY_LIST`)
   - `data: CategoryTreeItemResponseDto[]`
   - `meta: ListCategoriesMetaDto` (`total` = contagem de categorias raiz).

7. **`ListTransactionsQueryDto` (`GET /transactions`):**
   - Adiciona:
     ```ts
     @ApiPropertyOptional({
       description: 'Quando true (padrão) e categoryId for informado, inclui transações das subcategorias da categoria pai (inclusive arquivadas).',
       default: true,
       example: true,
     })
     @Transform(parseBooleanTransformValue)
     @IsBoolean()
     @IsOptional()
     includeSubcategories?: boolean;
     ```
   - `TransactionResponseDto` permanece inalterado.

## Estratégia de Testes (`docs/tests/README.md`)

1. **Unitários (`api/src/**/*.spec.ts` — `npm test`):**
   - Entidade `Category` e `CategoryFactory`: `parentId`, `isRoot`, `isSubcategory`, `changeParentId`, bloqueio de auto-referência e pai em categoria técnica/sistêmica.
   - Todos os use cases de `categories` (`Create`, `Update`, `Archive`, `Unarchive`, `Delete`, `DeleteWithMerge`, `Get`, `List`, `ProvisionDefaultCategories`): caminhos felizes, herança de `type`/`includeInReports`, todos os bloqueios de hierarquia e lifecycle, lock transacional e invalidação pós-commit.
   - `CachedCategoryRepository`: chaves `v2`, serialização/hidratação de `parentId`, unicidade por escopo `(userId, type, parentId, name)`, skip de `cache.set` sob `options.manager`, `invalidateUserCache`.
   - `ListTransactionsUseCase` e `TransactionRepository`: expansão de `categoryId` com `includeSubcategories` default `true`, opt-out `false`, ignorar sem `categoryId`, summary coerente.
   - DTOs (`CreateCategoryDto`, `UpdateCategoryDto`, `ListTransactionsQueryDto`) e `AppExceptionFilter` (novos códigos HTTP).

2. **E2E (`api/test/categories-subcategories.e2e-spec.ts` — `npm run test:e2e`, sem Docker):**
   - Contrato HTTP completo via NestJS + Supertest cobrindo todos os endpoints de `categories` e o filtro hierárquico de `GET /transactions`, validando status HTTP, payloads (`parentId`, `children`, `meta.total`) e códigos `PlatformErrors`.
   - Documentação da suíte em `docs/tests/e2e/categories-subcategories.md` + atualização de `docs/tests/e2e/README.md`.

3. **Integração (`api/test/categories-subcategories-postgres-redis.integration-spec.ts` — `npm run test:integration`, Testcontainers `postgres:16-alpine` + `redis:7-alpine`):**
   - Migration `up -> down -> up`.
   - Compatibilidade N/N+1: SQL equivalente ao Code N (sem `parent_id`) + captura de erro `23505` com constraint `UQ_categories_user_type_name_not_archived`.
   - Blindagem real no PostgreSQL: `CHK_categories_parent_not_self`, `FK_categories_parent` (`ON DELETE NO ACTION` bloqueando `DELETE FROM categories` com `23503` e permitindo `DELETE FROM users` em cascata), e trigger `trg_categories_validate_hierarchy` contra SQL direto (3º nível, `user_id` diferente, `type` diferente, pai técnico/`is_system`, rebaixar pai com filha, alterar `type`/`is_system` de pai com filha, arquivar pai com subcategoria ativa e criar/reativar subcategoria ativa sob pai arquivado).
   - Concorrência real no PostgreSQL (operações paralelas de rebaixamento vs. criação de filha; arquivamento de pai vs. criação/desarquivamento de filha).
   - Queries reais de `GET /categories` (paginação por raiz, `search` em raiz/filha com acentos e caracteres especiais, `includeArchived`) e `GET /transactions` (listagem + `summary` com subcategorias ativas e arquivadas + `includeSubcategories=false`).
   - Cache Redis real (`categories:v2:*`, isolamento de payloads legados `categories:*`, invalidação pós-commit e ausência de poluição em rollback).
   - Documentação da suíte em `docs/tests/integration/categories-subcategories-postgres-redis.md` + atualização de `docs/tests/integration/README.md`.
   - **Impacto na CI:** nenhum (reutiliza as mesmas imagens e jobs já existentes).

## Impacto Documental

- `docs/database/schema.md`: atualizar seção `categories` (coluna `parent_id`, `CHK_categories_parent_not_self`, `FK_categories_parent`, `idx_categories_parent_user`, `UQ_categories_user_type_name_not_archived` com `NULLS NOT DISTINCT`, trigger `trg_categories_validate_hierarchy` e função `validate_category_hierarchy()` em Objetos Auxiliares).
- `docs/categories/decisions/categories.md` (e/ou `docs/categories/decisions/subcategories.md` referenciado no `docs/categories/README.md`): consolidar todas as 18 decisões fechadas do Notion + decisão de `ON DELETE NO ACTION`.
- `docs/integrations/categories/`: atualizar `README.md`, `create-category.md`, `list-categories.md`, `get-category.md`, `update-category.md`, `archive-category.md`, `unarchive-category.md`, `delete-category.md`, `delete-category-with-merge.md`.
- `docs/integrations/transactions/list-transactions.md`: documentar comportamento hierárquico de `categoryId` e parâmetro `includeSubcategories`.
- `docs/tests/`: adicionar páginas das novas suítes E2E e integração e atualizar os índices.
- `docs/specs/README.md`: indexar a spec `categories/subcategories`.
