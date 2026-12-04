# `categories-subcategories-postgres-redis.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/categories-subcategories-postgres-redis.integration-spec.ts`
- Categoria: integração
- Objetivo: validar em PostgreSQL 16 e Redis 7 reais a migration `1789200000000-AddCategorySubcategories`, a compatibilidade N/N+1, as proteções estruturais de banco (`CHK_categories_parent_not_self`, `FK_categories_parent`, `UQ_categories_user_type_name_not_archived` com `NULLS NOT DISTINCT`, trigger `trg_categories_validate_hierarchy`), o ciclo de vida completo de categorias e subcategorias (criação, herança, listagem em árvore, detalhe, reorganização, arquivamento/desarquivamento, exclusão/merge, concorrência `FOR UPDATE`), o filtro hierárquico em `ListTransactionsUseCase` + `TransactionRepository` e o cache Redis `categories:v2:*` (isolamento, preservação de `parentId`, invalidação pós-commit e rollback safety).
- Fora de escopo: camada HTTP NestJS (`CategoriesController`, `TransactionsController`, guards, DTOs Swagger — cobertos em `categories-subcategories.e2e-spec.ts`), BullMQ/workers e provedores externos.

## Comportamentos comprovados

- **Bloco A — Migration `up -> down -> up`, compatibilidade N/N+1 e proteção em banco:**
  - `AddCategorySubcategories1789200000000` executa `up -> down -> up` de forma limpa e idempotente, criando e removendo `parent_id`, `FK_categories_parent` (`ON DELETE NO ACTION`), `CHK_categories_parent_not_self`, `idx_categories_parent_user` (`(parent_id, user_id) WHERE parent_id IS NOT NULL`), `UQ_categories_user_type_name_not_archived` (com `NULLS NOT DISTINCT`), `validate_category_hierarchy()` e `trg_categories_validate_hierarchy`;
  - `migration.down()` falha explicitamente no gate de pré-condição antes de executar qualquer `DROP` quando existirem subcategorias (`parent_id IS NOT NULL`) ou duplicatas ativas em `(user_id, type, name)`, mantendo `trg_categories_validate_hierarchy`, `validate_category_hierarchy()`, `idx_categories_parent_user` e `parent_id` intactos;
  - `INSERT` legado sem `parent_id` (Code N) grava `parent_id = NULL` e duplicação de nome ativo entre raízes colide com PostgreSQL `23505` em `UQ_categories_user_type_name_not_archived`;
  - mesmo nome ativo é permitido em subcategorias sob pais diferentes e entre raiz e subcategoria, mas proibido sob o mesmo pai (`23505`);
  - trigger `trg_categories_validate_hierarchy` rejeita 3º nível, `parent.user_id` divergente, `parent.type` divergente, pai ou filha sistêmico/técnico (`TRANSFER`/`ADJUSTMENT`), rebaixamento de raiz com filhas (ativas ou arquivadas), alteração de `user_id`/`type`/`is_system` de raiz com filhas, arquivamento de raiz com subcategoria ativa (permitindo após todas as filhas arquivadas) e criação/reativação de subcategoria ativa sob pai arquivado (permitindo após desarquivar o pai); `CHK_categories_parent_not_self` rejeita auto-referência (`23514`);
  - `DELETE FROM categories` de pai com filha falha com PostgreSQL `23503` (`FK_categories_parent`), enquanto `DELETE FROM users` remove usuário, raiz e subcategorias em cascata com sucesso.
- **Bloco B — Ciclo de vida, reorganização e concorrência:**
  - `CreateCategoryUseCase` herda `type` e `includeInReports` do pai quando omitidos, mantém `colorToken = null` e `iconKey = null` crus, e rejeita `type` divergente, 3º nível, pai arquivado, pai de outro usuário e pai sistêmico/técnico;
  - `ListCategoriesUseCase` pagina exclusivamente por raízes (`meta.total`), ordena raízes e filhas de forma determinística, aplica `includeArchived` em raízes e filhas, e aplica `search` normalizada sem acentos (match na raiz retorna todas as filhas visíveis; match só na filha retorna a raiz apenas com as filhas correspondentes) com caracteres LIKE escapados (`%`);
  - `GetCategoryUseCase` retorna `children` para raízes (ativas por padrão, ou arquivadas quando a raiz está arquivada e `includeArchived` é omitido, ou todas com `includeArchived=true`) e `children === undefined` para subcategorias;
  - `UpdateCategoryUseCase` move subcategoria para outra raiz, promove subcategoria para raiz (`parentId: null`) e rebaixa raiz sem filhas preservando `id` e transações vinculadas, bloqueando rebaixamento de raiz com filha arquivada (`CategoryHierarchyDepthExceededError`);
  - `ArchiveCategoryUseCase`, `UnarchiveCategoryUseCase`, `DeleteCategoryUseCase` e `DeleteCategoryWithMergeUseCase` respeitam bloqueios sem cascata (`CategoryHasActiveSubcategoriesError`, `CategoryParentArchivedError`, `CategoryHasSubcategoriesError`) e permitem merge de subcategoria para o próprio pai movendo transações atomicamente;
  - chamadas concorrentes (`Promise.allSettled`) de `ArchiveCategoryUseCase` vs `CreateCategoryUseCase` e `UpdateCategoryUseCase` (rebaixamento) vs `CreateCategoryUseCase` serializam via `FOR UPDATE`, sem deadlock e sem violação das invariantes de banco.
- **Bloco C — Filtro hierárquico de transações:**
  - `ListTransactionsUseCase` + `TransactionRepository` com `categoryId` de raiz retornam por padrão transações da raiz, de subcategorias ativas e de subcategorias arquivadas (excluindo soft-deleted, outras raízes e outros usuários), refletindo o conjunto exato em `total`, `items` e `summary` (agrupado e por `type`);
  - `includeSubcategories: false` restringe listagem e `summary` apenas à categoria informada; filtro por subcategoria retorna apenas suas próprias transações; `includeSubcategories: false` sem `categoryId` é ignorado.
- **Bloco D — Cache Redis `categories:v2:*`, pós-commit e rollback safety:**
  - chaves `categories:v2:*` são isoladas em leitura/escrita de chaves legadas `categories:*` (`byId`, `listByUserId`, `listByUserIdAndType`), preservam `parentId` em JSON no ciclo serialize → Redis → hydrate, nunca sobrescrevem chaves legadas e atendem leituras subsequentes via cache hit;
  - mutações transacionais (`updateCategoryUseCase`, `deleteCategoryUseCase`) invalidam pós-commit **tanto** `categories:v2:*` **quanto** as chaves legadas `categories:*` (`DEL`), impedindo que um rollback para o Code N sirva dados desatualizados ou categorias excluídas antes do TTL de 5 minutos;
  - rollback após `cachedCategoryRepository.save(category, { manager })` não persiste no PostgreSQL nem polui o Redis.

## Composição

- Componentes reais: PostgreSQL 16 (`postgres:16-alpine`), Redis 7 (`redis:7-alpine`), `DataSource` + migrations TypeORM, `RedisService`, `CategoryRepository`, `CachedCategoryRepository`, `CategoryHierarchyQueryAdapter`, `TransactionRepository`, `CreateCategoryUseCase`, `UpdateCategoryUseCase`, `ArchiveCategoryUseCase`, `UnarchiveCategoryUseCase`, `DeleteCategoryUseCase`, `DeleteCategoryWithMergeUseCase`, `ListCategoriesUseCase`, `GetCategoryUseCase`, `ListTransactionsUseCase`.
- Componentes mockados: stubs mínimos para `ITransactionAttachmentRepository.countActiveByTransactionIds` (retornando `Map` vazio) e `FiscalNoteTransactionLifecyclePort.findActiveTransactionIds` (retornando `Set` vazio) em `ListTransactionsUseCase`.

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| Node.js | 24 | ambiente local / runner CI | sim |
| Docker | compatível com Testcontainers | daemon local ou CI | sim |
| PostgreSQL | `16-alpine` | Testcontainers, porta efêmera | sim |
| Redis | `7-alpine` | Testcontainers, porta efêmera | sim |

- Docker: obrigatório (containers descartáveis via Testcontainers).
- Rede externa: apenas pull inicial das imagens `postgres:16-alpine` e `redis:7-alpine` quando ausentes no cache local.
- Credenciais reais: nenhuma (banco, usuário, e-mails e senha Redis sintéticos).
- Portas: efêmeras, atribuídas pelo Testcontainers.

## Isolamento e cleanup

Cada cenário utiliza UUIDs, e-mails e categorias sintéticos criados após limpeza completa em `beforeEach`: `redisClient.flushdb()` e `TRUNCATE TABLE "transactions", "categories", "accounts", "account_templates", "users" CASCADE`. O teste `up -> down -> up` protege a restauração da migration `up` em bloco `try/finally`. Em `afterAll`, o teardown encerra `redisClient`, destrói `dataSource` e para ambos os containers (`postgres` e `redisContainer`) em blocos `try/finally` aninhados, tolerando falhas parciais de inicialização.

## Execução

```bash
# Diagnóstico direcionado
npx jest --config ./test/jest-integration.json --runInBand test/categories-subcategories-postgres-redis.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests` (sem alteração de pipeline ou nova imagem).
- Falhas de ambiente conhecidas: erro `Could not find a working container runtime strategy` antes dos testes indica Docker indisponível para o processo.

## Quando atualizar

Atualizar esta página quando mudarem a migration `1789200000000-AddCategorySubcategories`, as regras hierárquicas ou de ciclo de vida de `categories`, o filtro hierárquico em `ListTransactionsUseCase`/`TransactionRepository`, a estratégia de cache `categories:v2:*`, os stubs ou as imagens/dependências da suíte.
