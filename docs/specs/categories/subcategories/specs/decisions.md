---
area: categories
type: spec-decisions
status: current
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
  - ../../../../categories/decisions/categories.md
  - ../../../../database/schema.md
  - ../../../../database/migration-rollout.md
---

# Decisions — Subcategorias em 2 Níveis (N1)

Este registro consolida as 18 decisões de produto/arquitetura fechadas na etapa de design (Notion `Subcategorias — Danfy`, 03/12/2026) e os refinamentos arquiteturais técnicos definidos no estudo do código real.

## DEC-001 — Hierarquia fixa em 2 níveis na mesma tabela `categories` via `parent_id`

Status: accepted

Decision:
Modelar subcategorias na própria tabela `categories` por meio de `parent_id UUID NULL` (self-referencing FK), travando a profundidade máxima em 2 níveis (`Categoria Pai → N Subcategorias`, sem netas).

Reason:
- Mantém uma única FK (`category_id`) em `transactions` e nos módulos futuros (`budgets`, `fiscal_note_items`, `recurrences`), eliminando risco de dessincronização entre `category_id` e `subcategory_id`.
- Permite promover/rebaixar categorias preservando o mesmo UUID e todo o histórico sem migração de FKs.
- Evita CTEs recursivas e detecção de ciclos.

Impact:
`categories` ganha coluna `parent_id` nullable; `transactions` não precisa de alteração de schema.

## DEC-002 — Usar `ON DELETE NO ACTION` em vez de `ON DELETE RESTRICT` na `FK_categories_parent`

Status: accepted

Decision:
Criar `FK_categories_parent` (`parent_id -> categories.id`) com `ON DELETE NO ACTION` em vez de `ON DELETE RESTRICT`.

Reason:
`categories.user_id` referencia `users.id` com `ON DELETE CASCADE`. No PostgreSQL, `ON DELETE RESTRICT` valida imediatamente linha a linha e não é adiável, o que faz `DELETE FROM users` falhar com erro `23503` caso o cascade remova uma Categoria Pai antes de suas Filhas. Já `ON DELETE NO ACTION` valida ao final do statement: continua bloqueando com `23503` qualquer `DELETE FROM categories WHERE id = <pai>` que possua filhas, mas permite que `DELETE FROM users` apague Pai e Filhas juntos no mesmo statement.

Impact:
Preserva integralmente a blindagem contra deleção de pai com filhas sem quebrar exclusão de contas de usuário nem cleanups de testes por `users`.

## DEC-003 — Preservar nome da constraint `UQ_categories_user_type_name_not_archived` com `NULLS NOT DISTINCT`

Status: accepted

Decision:
Evoluir a unicidade ativa para `(user_id, type, parent_id, name) NULLS NOT DISTINCT WHERE is_archived = false` preservando exatamente o nome `UQ_categories_user_type_name_not_archived`, em uma única migration de Expand sem fase Contract posterior.

Reason:
Quatro use cases do código anterior (`CreateCategoryUseCase`, `UpdateCategoryUseCase`, `UnarchiveCategoryUseCase`, `ProvisionDefaultCategoriesUseCase`) verificam explicitamente o nome `UQ_categories_user_type_name_not_archived` para traduzir erro PostgreSQL `23505` em `409 Conflict`. Alterar esse nome quebraria instâncias de Code N durante deploy ou rollback. O PostgreSQL 16 suporta `NULLS NOT DISTINCT` nativamente, garantindo comportamento idêntico para raízes (`parent_id IS NULL`) e unicidade por pai para subcategorias.

Impact:
Rollback N/N+1 100% preservado sem necessidade de criar contrato temporário pendente em `docs/architecture/compatibility.md`.

## DEC-004 — Trigger `BEFORE INSERT OR UPDATE OF parent_id, user_id, type, is_system, is_archived` com `FOR SHARE`

Status: accepted

Decision:
Criar trigger `trg_categories_validate_hierarchy` disparando em `INSERT` ou `UPDATE OF parent_id, user_id, type, is_system, is_archived`, utilizando `SELECT ... FOR SHARE` no registro pai e protegendo também as regras de arquivamento pai/filha (`is_archived`).

Reason:
- Garante segunda linha de defesa diretamente no banco (mesmo `user_id`, mesmo `type`, pai gerenciável/não sistêmico, profundidade máxima = 1, proteção contra mutação de `user_id`/`type`/`is_system` em pais com filhas, bloqueio de arquivamento de pai com subcategoria ativa e bloqueio de criação/reativação de subcategoria ativa sob pai arquivado).
- Leva intencionalmente essa regra de ciclo de vida/negócio para o PostgreSQL como defense-in-depth e proteção durante janelas de rollback para o código legado `N` (cujo `ArchiveCategoryUseCase` não conhece subcategorias e poderia arquivar um pai deixando filhas ativas órfãs).
- O `FOR SHARE` na trigger serializa corridas entre criação/reativação de filha e rebaixamento/arquivamento/alteração do pai mesmo fora dos use cases da API.
- Restringir o disparo às 5 colunas estruturais/ciclo de vida evita overhead e locks desnecessários em edições visuais/descritivas comuns (`display_name`, `description`, `color_token`, `icon_key`, `sort_order`, `include_in_reports`).

Impact:
Integridade estrutural e de arquivamento pai/filha garantida em qualquer caminho de escrita no PostgreSQL; futuras evoluções nas regras de arquivamento de `categories` devem manter aplicação e trigger sincronizadas (documentado explicitamente em `docs/database/schema.md`).

## DEC-005 — Transações com `FOR UPDATE` ordenado por UUID e invalidação de cache Redis pós-commit

Status: accepted

Decision:
Executar as mutações hierárquicas (`Create` com pai, `Update`, `Archive`, `Unarchive`, `Delete`, `DeleteWithMerge`) em transações PostgreSQL adquirindo locks `FOR UPDATE` em ordem determinística por `id ASC` quando envolverem 2 categorias, e invalidar o cache Redis somente após o commit da transação (sem `cache.set` dentro de `options.manager`).

Reason:
- Evita race conditions (ex.: arquivar pai enquanto cria filha; rebaixar raiz enquanto cria filha).
- A ordenação determinística por UUID previne deadlocks em operações cruzadas simultâneas.
- Evitar escrita no Redis antes do commit impede que um rollback deixe dados inexistentes ou inconsistentes no cache.

Impact:
`ICategoryRepository` expõe métodos de lock `ForUpdate` e `invalidateUserCache`.

## DEC-006 — Versionamento explícito de chaves Redis (`categories:v2:*`) e invalidação de chaves legadas (`categories:*`)

Status: accepted

Decision:
Versionar todas as chaves de leitura e escrita de cache de `categories` em `CacheKeys` de `categories:*` para `categories:v2:*` ao adicionar `parentId` ao payload `CachedCategory`, mantendo `CacheKeys.categories.legacy.*` (`categories:id:*` e `categories:list:*`) exclusivamente para invalidação (`DEL`) em `CachedCategoryRepository.invalidateUserCache(...)` durante a janela de deploy/rollback.

Reason:
- `categories:v2:*` isola completamente leituras e escritas do Code N+1 (com `parentId` no payload) de instâncias antigas (Code N, sem `parentId`), seguindo o padrão de `CacheKeys.accounts` (`accounts:v2:*`), sem flush automático de cache no boot de `N+1`.
- Invalidar também as chaves legadas `categories:*` nas mutações do Code N+1 (sem nunca escrever nelas) impede que um rollback para o Code N antes do TTL de 5 minutos sirva dados desatualizados ou categorias já excluídas que estavam em cache legado.
- **Nota operacional (janela inversa `N+1 -> N -> N+1`):** caso ocorra rollback `N+1 -> N` seguido de re-deploy de `N+1` dentro da janela de TTL de 5 minutos, mutações feitas pelo Code `N` não invalidam `categories:v2:*`; por isso, deve-se limpar as chaves `categories:v2:*` no Redis (ou aguardar a expiração do TTL de 5 minutos) antes de reativar `N+1`.

Impact:
Zero risco de desserialização incompleta durante rollout, coerência das chaves legadas preservada na janela de rollback e procedimento operacional explícito para re-deploy rápido após rollback.

## DEC-007 — `type` opcional em `POST /categories` quando `parentId` for informado

Status: accepted

Decision:
Em `POST /categories`, `type` continua obrigatório para categorias raiz (`parentId` ausente/`null`), mas passa a ser opcional quando `parentId` é informado — herdando automaticamente `parent.type`. Caso o cliente envie `type` junto com `parentId`, o backend valida igualdade e rejeita divergência com `409 CATEGORY_PARENT_TYPE_MISMATCH`.

Reason:
Elimina redundância desnecessária para o cliente ao criar subcategorias (alinhado ao Cenário 1 da Issue `#158`), sem quebrar clientes que prefiram enviar `type` explicitamente.

Impact:
Validação condicional em `CreateCategoryDto` e resolução de tipo no `CreateCategoryUseCase`.

## DEC-008 — Tokens visuais (`colorToken`, `iconKey`) crus no payload e `includeInReports` herdado na criação

Status: accepted

Decision:
- `colorToken` e `iconKey` em subcategorias persistem e retornam o valor cru (`null` quando não sobrescritos), sem adicionar campos computados extras no JSON; o frontend aplica herança visual a partir do objeto pai.
- `includeInReports` continua booleano independente por categoria; quando omitido na criação de uma subcategoria, herda o valor atual de `parent.includeInReports`.

Reason:
Mantém o contrato HTTP limpo, explícito sobre o que foi sobrescrito vs. herdado, e compatível com edição individual posterior.

Impact:
`CategoryResponseDto` não ganha campos duplicados de cor/ícone efetivos.

## DEC-009 — Árvore agrupada em `GET /categories` e `children[]` em `GET /categories/:id` para raízes

Status: accepted

Decision:
- `GET /categories` retorna diretamente raízes paginadas com `children[]` (sem criar rota `/categories/tree`).
- Na busca (`search`), se o termo corresponder à Categoria Pai, retorna a raiz com **todas** as suas filhas visíveis (respeitando `includeArchived`); se corresponder apenas a subcategorias, retorna a raiz contendo somente as subcategorias que casaram.
- `GET /categories/:id` retorna `children[]` quando o `:id` for uma Categoria Raiz (`parentId = null`), aceitando query param opcional `includeArchived` (quando omitido em raiz arquivada, retorna suas filhas arquivadas), e omite `children` quando for uma Subcategoria (`parentId != null`).
- `POST /categories` e `PATCH /categories/:id` retornam `CategoryResponseDto` plano com `parentId`.

Reason:
Evita que o frontend precise reconstruir árvores sobre páginas planas, impede quebra de pai/filhas entre páginas e facilita a tela de detalhe/edição de uma Categoria Pai em `GET /categories/:id`.

Impact:
Separação limpa entre `CategoryResponseDto` (`object: 'category.item'`, plano em `POST`/`PATCH` e subcategoria em `GET /categories/:id`), `CategoryTreeItemResponseDto` (`object: 'category.tree_item'`, itens em `GET /categories` e raiz em `GET /categories/:id`) e `ListCategoriesResponseDto` (`object: 'category.list'`), permitindo narrowing seguro via `object`.

## DEC-010 — Lifecycle explícito (sem cascata) e bloqueios claros via `PlatformErrors`

Status: accepted

Decision:
Não executar arquivamento, desarquivamento ou merge em cascata na V1:
- Arquivar pai com filha ativa -> bloqueado (`409 CATEGORY_HAS_ACTIVE_SUBCATEGORIES`).
- Arquivar pai quando todas as filhas já estão arquivadas -> permitido.
- Desarquivar filha com pai arquivado -> bloqueado (`409 CATEGORY_PARENT_ARCHIVED`).
- Delete simples ou delete-with-merge de pai com qualquer filha (ativa ou arquivada) -> bloqueado (`409 CATEGORY_HAS_SUBCATEGORIES`).
- Delete-with-merge de subcategoria -> permitido para qualquer categoria ativa gerenciável do mesmo `userId` e mesmo `type` (inclusive o próprio pai).
- Rebaixar raiz com qualquer filha (ativa ou arquivada) -> bloqueado (`409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED`).

Reason:
Evita efeitos colaterais silenciosos em massa sobre finanças do usuário e mantém cada bloqueio acionável na UI por meio de códigos `PlatformErrors` distintos.

Impact:
6 novos códigos de erro estáveis centralizados em `CategoryErrorCodes` (`api/src/modules/categories/application/errors/category-error-codes.constants.ts`) e registrados em `AppExceptionFilter`.

## DEC-011 — Resolução hierárquica de `GET /transactions?categoryId=...` na camada de aplicação (sem `JOIN` em `TransactionRepository`)

Status: accepted

Decision:
Em `ListTransactionsUseCase`, quando `categoryId` estiver presente e `includeSubcategories !== false`, consultar a porta pública `CategoryHierarchyQueryPort.findSubcategoryIdsByParentId(categoryId, userId)` (implementada por `CategoryHierarchyQueryAdapter`, incluindo subcategorias arquivadas) e filtrar `transaction.category_id IN (:...categoryIds)` em `TransactionRepository` (tanto na listagem quanto no `summary`). Quando `includeSubcategories` for enviado sem `categoryId`, o parâmetro é ignorado. `TransactionResponseDto` permanece inalterado (retorna apenas `categoryId`).

Reason:
- Respeita `docs/architecture/module-boundaries.md`, evitando injetar `ICategoryRepository` diretamente em `transactions` (`DT-01`) e evitando acoplar o SQL de `TransactionRepository` à tabela `categories` (`DT-02`).
- Aproveita diretamente o índice `idx_transactions_category_date` em `transactions` e `idx_categories_parent_user` em `categories`.
- Incluir subcategorias arquivadas no filtro da Pai preserva a integridade do histórico financeiro agregado.

Impact:
Zero alterações no schema de `transactions` e zero quebra de contrato no `TransactionResponseDto`.

## DEC-012 — Onboarding (`user.created`) permanece plano na V1

Status: accepted

Decision:
Manter `ONBOARDING_CATEGORY_TEMPLATES` e `ProvisionDefaultCategoriesUseCase` criando apenas categorias raiz (`parentId = null`).

Reason:
O fluxo de onboarding será revisitado separadamente em iniciativa própria.

Impact:
Apenas ajuste da assinatura de checagem de unicidade em `ProvisionDefaultCategoriesUseCase` para passar `parentId = null`.
