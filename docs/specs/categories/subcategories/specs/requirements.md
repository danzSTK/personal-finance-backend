---
area: categories
type: spec-requirements
status: current
related:
  - ../../../../categories/README.md
  - ../../../../categories/decisions/categories.md
  - ../../../../database/schema.md
  - ../../../../database/migration-rollout.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../integrations/categories/README.md
  - ../../../../integrations/transactions/list-transactions.md
---

# Requirements — Subcategorias em 2 Níveis (N1)

## Objetivo

Permitir que o usuário organize suas categorias financeiras em uma hierarquia fixa de **2 níveis** (**Categoria Pai → N Subcategorias**), preservando a visão agregada por categoria principal em listagens e filtros de transações, com blindagem dupla (domínio + PostgreSQL), retrocompatibilidade N/N+1 e zero impacto negativo no histórico existente de `transactions`.

## Contexto e Fontes

- **Issue GitHub:** `#158`
- **Documento de design de produto (Notion):** `Subcategorias — Danfy` (18 decisões fechadas em 03/12/2026)
- **Documentação viva de categorias:** `docs/categories/decisions/categories.md`
- **Schema atual:** `docs/database/schema.md`
- **Política de rollout de banco:** `docs/database/migration-rollout.md`
- **Fronteiras entre módulos:** `docs/architecture/module-boundaries.md`
- **Integrações HTTP afetadas:** `docs/integrations/categories/*.md` e `docs/integrations/transactions/list-transactions.md`

Esta entrega corresponde à **Etapa 1** da evolução de planejamento financeiro da Danfy, preparando a fundação de dados e domínio para **Orçamentos por Categoria/Subcategoria** (Etapa 2) e **Ponte NFC-e ↔ Subcategorias** (Etapa 3).

## Escopo (In Scope)

- Suporte à relação hierárquica opcional `parentId` (até 2 níveis: Raiz → Subcategoria) no módulo `categories` (domínio, fábrica, casos de uso, persistência, cache Redis e camada HTTP).
- Regras completas de criação, edição/reorganização (`mover`, `promover`, `rebaixar`), arquivamento, desarquivamento, delete simples e delete com merge respeitando a hierarquia e concorrência.
- Evolução de `GET /categories` para retornar a árvore agrupada (paginada por categorias raiz, cada uma com `children[]` ordenadas por `sortOrder`), com suporte a `search`, `type` e `includeArchived`.
- Evolução de `GET /categories/:id` para incluir `parentId` e, quando a categoria consultada for raiz (`parentId = null`), retornar também suas `children[]`.
- Evolução de `GET /transactions` (listagem e `summary`) para que o filtro `categoryId` de uma categoria pai inclua automaticamente transações da pai e de todas as suas subcategorias (inclusive arquivadas) por padrão, com opt-out explícito via `includeSubcategories=false`.
- Migration única de **Expand** 100% compatível com rollout/rollback N/N+1 (`parent_id`, `CHECK`, `FK_categories_parent`, `idx_categories_parent_user`, recriação de `UQ_categories_user_type_name_not_archived` com `NULLS NOT DISTINCT` e trigger de integridade hierárquica no PostgreSQL).
- Versionamento explícito das chaves Redis de `categories` (`categories:v2:*`) e invalidação segura pós-commit.
- Cobertura de testes unitários, E2E (contrato HTTP) e integração real com PostgreSQL 16 + Redis 7.
- Atualização da documentação viva (`docs/categories/decisions/`, `docs/database/schema.md`, `docs/integrations/categories/`, `docs/integrations/transactions/`, `docs/tests/`, `docs/specs/README.md`).

## Fora de Escopo (Out of Scope)

- Hierarquia com mais de 2 níveis (subcategoria de subcategoria / árvore recursiva).
- Arquivamento, desarquivamento ou merge em cascata de Categoria Pai com suas subcategorias.
- Alteração das categorias default provisionadas no onboarding (`user.created`), que permanecem planas (somente raízes) nesta entrega.
- Orçamentos por categoria/subcategoria e cálculo de Saldo Livre vs. Comprometido (Etapa 2).
- Rateio de uma mesma transação ou itens de NFC-e em múltiplas subcategorias (Etapa 3).
- Recorrências, assinaturas e parcelamentos (Etapa 4).
- Tags livres N:N independentes de categoria.
- Alteração no payload de `TransactionResponseDto` (continua retornando apenas `categoryId`, sem embutir objeto `category` ou `parentCategoryId`).

## Regras de Negócio

### RN-01 — Hierarquia fixa em 2 níveis (`Pai → N Filhas`)
- WHEN uma categoria é criada sem `parentId` (ou com `parentId = null`)
- THE SYSTEM SHALL considerá-la uma **Categoria Raiz** (`parentId = null`), podendo possuir 0 ou N subcategorias.
- WHEN uma categoria possui `parentId != null`
- THE SYSTEM SHALL considerá-la uma **Subcategoria**, que nunca poderá ser pai de outra categoria nem pai de si mesma (`parentId !== id`).

### RN-02 — Elegibilidade de tipos e categorias gerenciáveis
- WHEN o usuário tentar criar uma subcategoria sob uma categoria pai, ou mover/rebaixar uma categoria para sob outra
- THE SYSTEM SHALL permitir apenas quando tanto a categoria pai quanto a filha pertencerem ao mesmo `userId`, tiverem `type` em `INCOME | EXPENSE | INVESTMENT`, `isSystem = false` e `!isTechnical`.
- IF o `parentId` apontar para categoria inexistente, de outro usuário, técnica (`TRANSFER` ou `ADJUSTMENT`) ou sistêmica (`isSystem = true`)
- THEN THE SYSTEM SHALL rejeitar a operação com `404` (`CATEGORY_PARENT_NOT_FOUND`), sem vazar existência de recursos de outros tenants ou internos.

### RN-03 — Criação de subcategoria, herança de `type`, tokens visuais e `includeInReports`
- WHEN o cliente enviar `POST /categories` **sem** `parentId` (ou com `parentId = null`)
- THE SYSTEM SHALL exigir `type` obrigatório (`INCOME | EXPENSE | INVESTMENT`).
- WHEN o cliente enviar `POST /categories` **com** `parentId` preenchido
- THE SYSTEM SHALL validar que o pai existe, é gerenciável, está **ativo** (`isArchived = false`) e é **raiz** (`parentId = null`).
- IF o campo `type` for omitido na criação de subcategoria
- THEN THE SYSTEM SHALL herdar automaticamente `parent.type`.
- IF o campo `type` for informado na criação de subcategoria e divergir de `parent.type`
- THEN THE SYSTEM SHALL rejeitar a operação com `409` (`CATEGORY_PARENT_TYPE_MISMATCH`).
- IF `colorToken` ou `iconKey` forem omitidos (ou `null`) na criação de subcategoria
- THEN THE SYSTEM SHALL persistir e retornar `null` (valor cru; o frontend aplica herança visual a partir do pai quando `null`, e usa o valor próprio quando preenchido).
- IF `includeInReports` for omitido na criação de subcategoria
- THEN THE SYSTEM SHALL herdar o valor atual de `parent.includeInReports` como default inicial (podendo ser alterado individualmente depois).

### RN-04 — Unicidade de `name` canônico por escopo do pai
- WHEN uma categoria ativa (`isArchived = false`) é criada, renomeada, reorganizada (`parentId` alterado) ou desarquivada
- THE SYSTEM SHALL garantir unicidade do nome canônico `name` dentro da tupla `(userId, type, parentId, name)` entre registros ativos (`isArchived = false`).
- Categorias raiz (`parentId = null`) não podem repetir `name` ativo dentro do mesmo `(userId, type)`.
- Subcategorias sob o **mesmo** pai não podem repetir `name` ativo.
- Subcategorias sob **pais diferentes** PODEM ter o mesmo `name` ativo (ex.: `Alimentação > Outros` e `Transporte > Outros`).
- Uma subcategoria PODE ter o mesmo `name` que uma categoria raiz (escopos diferentes: `parentId = null` vs. `parentId = <uuid>`).
- IF houver colisão de nome ativo no escopo alvo
- THEN THE SYSTEM SHALL rejeitar com `409` (`CATEGORY_NAME_ALREADY_EXISTS`).

### RN-05 — Reorganização de hierarquia em `PATCH /categories/:id`
- O campo `type` permanece imutável.
- WHEN `parentId` for omitido (`undefined`) no `PATCH /categories/:id`
- THE SYSTEM SHALL preservar o `parentId` atual da categoria.
- WHEN `parentId: null` for enviado para uma subcategoria (**Promoção para raiz**)
- THE SYSTEM SHALL atualizar `parentId` para `null`, preservando o mesmo `id` e todas as `transactions` vinculadas, validando unicidade de `name` entre raízes ativas do mesmo `type`.
- WHEN `parentId: <novo-pai-id>` for enviado para uma subcategoria (**Mover para outro pai**)
- THE SYSTEM SHALL validar que o novo pai pertence ao mesmo `userId`, é raiz (`parentId = null`), gerenciável, ativo (`isArchived = false`) e possui o mesmo `type`, atualizando `parentId` e preservando o mesmo `id` e todas as transações.
- WHEN `parentId: <novo-pai-id>` for enviado para uma categoria raiz (**Rebaixar raiz para subcategoria**)
- THE SYSTEM SHALL validar todas as regras do novo pai **e** exigir que a categoria raiz não possua **nenhuma** subcategoria vinculada (nem ativa nem arquivada).
- IF a categoria raiz possuir ao menos uma subcategoria (ativa ou arquivada), ou o novo pai já for uma subcategoria
- THEN THE SYSTEM SHALL rejeitar com `409` (`CATEGORY_HIERARCHY_DEPTH_EXCEEDED`).
- IF `parentId` for igual ao próprio `id` da categoria
- THEN THE SYSTEM SHALL rejeitar com `400` (`INVALID_CATEGORY`).

### RN-06 — Arquivamento e Desarquivamento explícitos (sem cascata)
- WHEN o usuário solicitar `PATCH /categories/:id/archive` em uma Categoria Pai
- IF existir ao menos uma subcategoria **ativa** (`isArchived = false`) vinculada a essa Pai
- THEN THE SYSTEM SHALL bloquear o arquivamento com `409` (`CATEGORY_HAS_ACTIVE_SUBCATEGORIES`).
- IF todas as subcategorias da Pai já estiverem arquivadas (ou não houver filhas)
- THEN THE SYSTEM SHALL permitir arquivar a Categoria Pai.
- WHEN o usuário solicitar `PATCH /categories/:id/unarchive` em uma Subcategoria
- IF a Categoria Pai estiver arquivada (`isArchived = true`)
- THEN THE SYSTEM SHALL bloquear o desarquivamento com `409` (`CATEGORY_PARENT_ARCHIVED`).
- IF a Categoria Pai estiver ativa e não houver conflito de `name` no escopo do pai
- THEN THE SYSTEM SHALL desarquivar a Subcategoria.

### RN-07 — Delete simples bloqueado enquanto houver subcategorias
- WHEN o usuário solicitar `DELETE /categories/:id` em uma Categoria Pai
- IF existir qualquer subcategoria vinculada (ativa **ou** arquivada)
- THEN THE SYSTEM SHALL bloquear a exclusão com `409` (`CATEGORY_HAS_SUBCATEGORIES`).
- IF não houver subcategorias vinculadas, mas houver transações vinculadas
- THEN THE SYSTEM SHALL bloquear com `409` (`CATEGORY_HAS_TRANSACTIONS`).
- IF não houver subcategorias nem transações vinculadas
- THEN THE SYSTEM SHALL remover fisicamente a categoria.

### RN-08 — Delete com Merge envolvendo Subcategorias e Categorias Pai
- WHEN o usuário solicitar `POST /categories/:id/delete-with-merge` em uma **Subcategoria**
- THE SYSTEM SHALL permitir escolher qualquer categoria ativa e gerenciável do mesmo `userId` e mesmo `type` como destino — seja outra Subcategoria ou uma Categoria Pai (inclusive o **próprio Pai** da subcategoria) — movendo todas as transações atomicamente para o destino e removendo a subcategoria origem.
- WHEN o usuário solicitar `POST /categories/:id/delete-with-merge` em uma **Categoria Pai**
- IF existir qualquer subcategoria vinculada à Pai (ativa **ou** arquivada)
- THEN THE SYSTEM SHALL bloquear a operação com `409` (`CATEGORY_HAS_SUBCATEGORIES`).

### RN-09 — Transações aceitam Pai ou Subcategoria
- WHEN o usuário cria, edita ou confirma uma `Transaction` (`INCOME` ou `EXPENSE`)
- THE SYSTEM SHALL continuar aceitando qualquer categoria ativa e gerenciável do usuário com `type` compatível, seja Categoria Raiz ou Subcategoria.

### RN-10 — Listagem agrupada em árvore em `GET /categories`
- WHEN o cliente consultar `GET /categories`
- THE SYSTEM SHALL retornar `data[]` contendo apenas **Categorias Raiz** (`parentId = null`), cada uma trazendo `children: [...]` com suas subcategorias ordenadas por `(sortOrder ASC, displayName ASC, createdAt ASC, id ASC)`.
- THE SYSTEM SHALL calcular paginação (`page`, `limit`, `meta.total`, `meta.totalPages`, `hasNextPage`, `hasPreviousPage`) exclusivamente sobre as **categorias raiz**, garantindo que um Pai nunca seja separado de suas filhas entre páginas.
- WHEN `includeArchived = false` (padrão)
- THE SYSTEM SHALL retornar apenas raízes ativas contendo apenas filhas ativas.
- WHEN `includeArchived = true`
- THE SYSTEM SHALL retornar raízes ativas e arquivadas, cada qual contendo suas filhas ativas e arquivadas.
- WHEN `search` for informado
- IF `search` corresponder à Categoria Raiz (por `displayName` case-insensitive ou `name` canônico)
- THEN THE SYSTEM SHALL retornar essa Categoria Raiz com **todas** as suas subcategorias visíveis (respeitando `includeArchived`).
- IF `search` **não** corresponder à Categoria Raiz, mas corresponder a uma ou mais de suas subcategorias visíveis
- THEN THE SYSTEM SHALL retornar a Categoria Raiz correspondente contendo **apenas** as subcategorias que satisfizeram `search`.
- WHEN o usuário não possui subcategorias
- THE SYSTEM SHALL retornar todas as categorias no primeiro nível de `data[]` com `parentId: null` e `children: []`.

### RN-11 — Detalhe de categoria em `GET /categories/:id`
- WHEN o cliente consultar `GET /categories/:id` para uma **Categoria Raiz** (`parentId = null`)
- THE SYSTEM SHALL retornar os campos da categoria com `parentId: null` **e** `children: [...]` ordenadas por `(sortOrder ASC, displayName ASC, createdAt ASC, id ASC)`.
- `GET /categories/:id` aceita o query param opcional `includeArchived` (`boolean`):
  - quando `includeArchived=true`, retorna filhas ativas e arquivadas;
  - quando `includeArchived=false`, retorna apenas filhas ativas;
  - quando `includeArchived` for omitido: se a raiz estiver ativa, retorna apenas filhas ativas; se a própria raiz estiver arquivada, retorna suas filhas arquivadas (pois raízes arquivadas só podem ter filhas arquivadas).
- WHEN o cliente consultar `GET /categories/:id` para uma **Subcategoria** (`parentId != null`)
- THE SYSTEM SHALL retornar os campos da subcategoria com `parentId: "<uuid>"` e **sem** o campo `children`.

### RN-12 — Filtro hierárquico de transações em `GET /transactions`
- WHEN o cliente consultar `GET /transactions?categoryId=<id>` (sem `includeSubcategories` ou com `includeSubcategories=true`)
- THE SYSTEM SHALL incluir na listagem (`data[]`), no `meta.total` e no `summary` tanto as transações vinculadas diretamente ao `categoryId` quanto as transações vinculadas a **todas as suas subcategorias pertencentes ao mesmo `userId`** — **incluindo subcategorias arquivadas**, preservando a integridade do histórico financeiro.
- WHEN o cliente consultar `GET /transactions?categoryId=<id>&includeSubcategories=false`
- THE SYSTEM SHALL filtrar apenas transações vinculadas diretamente ao `categoryId` informado.
- WHEN `includeSubcategories` for informado sem `categoryId`
- THE SYSTEM SHALL ignorar o parâmetro `includeSubcategories` e listar normalmente.
- WHEN `categoryId` apontar para uma subcategoria, para um UUID inexistente ou para categoria de outro usuário
- THE SYSTEM SHALL não expandir filhas de terceiros e aplicar apenas o filtro estrito por `userId` + `categoryId` (preservando multi-tenancy).

### RN-13 — Onboarding (`user.created`)
- WHEN um novo usuário for provisionado via `ProvisionDefaultCategoriesUseCase`
- THE SYSTEM SHALL continuar criando categorias default planas (`parentId = null`), validando unicidade de nome no escopo de raízes (`parentId = null`).

### RN-14 — Compatibilidade N/N+1 e Integridade em Banco
- WHEN a migration de Expand for aplicada ao PostgreSQL
- THE SYSTEM SHALL manter instâncias do código anterior (**Code N**) 100% operacionais (inclusive em rollback), preservando exatamente o nome do índice `UQ_categories_user_type_name_not_archived`.
- THE SYSTEM SHALL garantir integridade no PostgreSQL contra violações diretas de profundidade, tipo, ownership, categoria sistêmica/técnica e exclusão de pai com filhas, sem bloquear exclusão em cascata de `users` (`DELETE FROM users`).

## Casos Limite

- **Rebaixamento concorrente + criação de filha:** requisição A tenta rebaixar raiz `X` para filha de `Y` enquanto requisição B cria subcategoria sob `X`. Apenas uma pode vencer; nunca pode existir 3º nível.
- **Arquivamento de pai concorrente + criação/desarquivamento de filha:** requisição A arquiva pai `X` enquanto requisição B cria ou desarquiva filha de `X`. Apenas um estado consistente pode prevalecer; nunca pode existir filha ativa sob pai arquivado.
- **Reorganização cruzada concorrente (deadlock avoidance):** duas requisições simultâneas atualizando pares cruzados de categorias `(A -> B)` e `(B -> A)` devem adquirir locks `FOR UPDATE` em ordem determinística por UUID (`id ASC`), evitando deadlock.
- **Envio de `{ "parentId": null }` isolado no `PATCH /categories/:id`:** deve ser aceito como alteração válida (promoção para raiz) e não rejeitado como `CATEGORY_UPDATE_EMPTY`.
- **No-op no `PATCH /categories/:id` com mesmo `parentId`:** enviar o mesmo `parentId` atual não deve disparar falso conflito de unicidade de nome nem erro de profundidade.
- **Delete em cascata de `users`:** `DELETE FROM users WHERE id = <user>` para um usuário com categorias pai + filhas deve completar sem erro `23503`, enquanto `DELETE FROM categories WHERE id = <pai>` deve falhar com `23503`.
- **Busca com caracteres especiais (`%`, `_`, `!`) e acentos em `GET /categories?search=...`:** caracteres especiais devem continuar escapados e busca sem acento (ex.: `alimentacao`, `onibus`) deve casar via `name` canônico tanto em raízes quanto em filhas.
- **Rollback de transação com cache Redis:** se uma mutação falhar após escrita no `EntityManager` (rollback), o cache Redis não deve ficar envenenado com dados não commitados.
- **Payloads antigos no Redis durante deploy/rollback:** instâncias antigas (`categories:*`) e novas (`categories:v2:*`) usam namespaces disjuntos, evitando desserialização de objetos sem `parentId`.

## Critérios de Aceitação

- [ ] **CA-01:** Criar subcategoria com `parentId` omitindo `type`, `colorToken`, `iconKey` e `includeInReports` cria com `type = parent.type`, `colorToken = null`, `iconKey = null` e `includeInReports = parent.includeInReports`.
- [ ] **CA-02:** Rejeição estruturada (`PlatformErrors`) para 3º nível, auto-referência, pai técnico/`isSystem`, pai arquivado, divergência de `type` ou pai de outro usuário.
- [ ] **CA-03:** Unicidade por escopo do pai permite `Alimentação > Outros` e `Transporte > Outros` simultaneamente, mas bloqueia duplicata sob o mesmo pai (`409 CATEGORY_NAME_ALREADY_EXISTS`).
- [ ] **CA-04:** Reorganização (`PATCH /categories/:id`) permite mover subcategoria entre raízes compatíveis, promover para raiz (`parentId: null`) e rebaixar raiz sem filhas preservando `id` e transações; bloqueia rebaixar raiz com qualquer filha (ativa ou arquivada).
- [ ] **CA-05:** Lifecycle explícito: bloqueia arquivar pai com filha ativa (`CATEGORY_HAS_ACTIVE_SUBCATEGORIES`), permite arquivar pai quando todas as filhas estão arquivadas, bloqueia desarquivar filha com pai arquivado (`CATEGORY_PARENT_ARCHIVED`), bloqueia delete simples e delete-with-merge de pai com qualquer filha (`CATEGORY_HAS_SUBCATEGORIES`), e permite delete-with-merge de subcategoria para qualquer categoria ativa compatível (inclusive o próprio pai).
- [ ] **CA-06:** `GET /categories` pagina por raízes, retorna `children[]` ordenadas por `sortOrder`, respeita `includeArchived` e aplica regra de `search` (match na raiz traz todas as filhas visíveis; match apenas na filha traz a raiz com as filhas que casaram). `GET /categories/:id` retorna `children[]` para raízes e omite `children` para subcategorias.
- [ ] **CA-07:** `GET /transactions?categoryId=<pai>` inclui transações da pai, de subcategorias ativas e de subcategorias arquivadas em `data[]`, `meta.total` e `summary` por padrão; com `includeSubcategories=false`, retorna apenas transações diretas da categoria informada.
- [ ] **CA-08:** Migration única de Expand validada em PostgreSQL 16 real (`up -> down -> up`, compatibilidade Code N, trigger, `ON DELETE NO ACTION` com cascade de `users`, concorrência), cache Redis `v2` validado e toda a documentação viva sincronizada.
