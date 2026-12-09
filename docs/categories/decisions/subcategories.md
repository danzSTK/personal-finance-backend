---
area: categories
type: decision
status: current
related:
  - ../README.md
  - ./categories.md
  - ../../budgets/README.md
  - ../../budgets/decisions/monthly-budgets.md
  - ../../database/schema.md
  - ../../integrations/categories/README.md
  - ../../integrations/transactions/list-transactions.md
---

# Subcategorias em 2 Níveis (N1)

## Decisão

Adotar uma hierarquia fixa de **2 níveis** (**Categoria Pai -> N Subcategorias**) na própria tabela `categories` por meio da coluna auto-referenciada `parent_id UUID NULL`, sem criação de tabela separada, com blindagem dupla (domínio/aplicação e PostgreSQL), ciclo de vida explícito sem cascata e filtro hierárquico transparente em transações.

As regras e escolhas consolidadas são:

1. **Hierarquia fixa em 2 níveis (`parent_id` na mesma tabela):**
   - Categorias sem pai (`parentId = null`) são **Categorias Raiz** e podem possuir 0 ou N subcategorias.
   - Categorias com pai (`parentId != null`) são **Subcategorias** e nunca podem ser pai de outra categoria nem pai de si mesmas (`parentId !== id`).
   - `transactions` continua referenciando apenas `category_id` (aceitando tanto categorias raiz quanto subcategorias), sem `subcategory_id` paralelo e sem mudança de schema em `transactions`.

2. **Elegibilidade de categorias gerenciáveis:**
   - Categorias sistêmicas (`isSystem = true`) e técnicas (`TRANSFER`, `ADJUSTMENT`) nunca podem ter pai nem possuir subcategorias.
   - Pai e filha devem pertencer obrigatoriamente ao mesmo `userId` e ter tipo gerenciável compatível (`INCOME`, `EXPENSE` ou `INVESTMENT`).
   - Quando `parentId` aponta para registro inexistente, de outro usuário, sistêmico ou técnico, a API rejeita com `404 CATEGORY_PARENT_NOT_FOUND` (sem vazar existência de recursos internos ou de outros tenants).

3. **Herança de `type` e imutabilidade:**
   - Em `POST /categories`, `type` é obrigatório para categorias raiz e opcional quando `parentId` é informado, herdando automaticamente `parent.type`.
   - Caso `type` seja informado junto de `parentId` e divirja de `parent.type`, a operação falha com `409 CATEGORY_PARENT_TYPE_MISMATCH`.
   - Na edição (`PATCH /categories/:id`), `type` permanece imutável.

4. **Herança de `includeInReports` e tokens visuais crus:**
   - `includeInReports` continua independente por categoria; quando omitido na criação de uma subcategoria, herda como default o valor atual de `parent.includeInReports`, podendo ser sobrescrito depois de forma independente.
   - `colorToken` e `iconKey` são opcionais e independentes: são persistidos e retornados crus como salvos no banco (`null` na subcategoria quando não sobrescritos). O backend não computa campos efetivos extras; a herança visual quando `null` é responsabilidade do frontend.

5. **Unicidade de nome canônico por escopo do pai:**
   - A unicidade ativa vale para a tupla `(user_id, type, parent_id, name)` com `NULLS NOT DISTINCT WHERE is_archived = false`.
   - Irmãs ativas sob o mesmo pai (incluindo raízes onde `parent_id IS NULL`) não podem repetir `name` canônico.
   - Subcategorias sob pais diferentes podem repetir o mesmo `name` (ex.: `Alimentação > Outros` e `Transporte > Outros`), assim como uma subcategoria pode ter o mesmo `name` de uma raiz.
   - O nome físico do índice `UQ_categories_user_type_name_not_archived` foi preservado para manter compatibilidade N/N+1 durante deploy e rollback.

6. **Reorganização (`PATCH /categories/:id`: mover, promover e rebaixar):**
   - Subcategorias podem ser movidas para outra categoria raiz ativa, gerenciável e do mesmo `type`, ou promovidas para raiz enviando `parentId: null`, preservando o mesmo `id` e todo o histórico de transações.
   - Uma categoria raiz só pode ser rebaixada para subcategoria se **não** possuir nenhuma subcategoria vinculada (nem ativa nem arquivada); caso contrário, falha com `409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED` (mesmo código aplicado ao tentar vincular um pai que já é subcategoria).
   - Auto-referência (`parentId === id`) falha com `400 INVALID_CATEGORY`.

7. **Arquivamento e desarquivamento explícitos (sem cascata):**
   - Arquivar uma categoria pai que possua ao menos uma subcategoria ativa (`isArchived = false`) é bloqueado com `409 CATEGORY_HAS_ACTIVE_SUBCATEGORIES`.
   - Quando todas as filhas já estiverem arquivadas (ou não houver filhas), o arquivamento da raiz é permitido.
   - Desarquivar uma subcategoria cujo pai esteja arquivado é bloqueado com `409 CATEGORY_PARENT_ARCHIVED`.
   - Desarquivar uma categoria pai **não** desarquiva automaticamente suas subcategorias.

8. **Exclusão simples e exclusão com merge:**
   - `DELETE /categories/:id` e `POST /categories/:id/delete-with-merge` são bloqueados para qualquer categoria pai que possua subcategorias vinculadas (ativas **ou** arquivadas) com `409 CATEGORY_HAS_SUBCATEGORIES`.
   - Uma subcategoria pode ser deletada diretamente se não possuir transações, ou removida via `delete-with-merge` movendo suas transações para qualquer categoria ativa e gerenciável do mesmo `userId` e mesmo `type` — inclusive outra subcategoria, outra raiz ou a **própria categoria pai**.

9. **Lançamentos e filtro hierárquico em transações:**
   - Transações aceitam tanto categorias pai quanto subcategorias ativas e gerenciáveis do tipo compatível.
   - Em `GET /transactions`, o parâmetro opcional `includeSubcategories` (default `true`) faz o filtro `categoryId` de uma categoria pai retornar transações da própria pai e de **todas** as suas subcategorias (incluindo subcategorias arquivadas) em `data`, `meta.total` e `summary`.
   - Com `includeSubcategories=false`, filtra apenas transações com `categoryId` exato. Sem `categoryId`, `includeSubcategories` é ignorado.
   - A expansão de IDs ocorre na camada de aplicação (`ListTransactionsUseCase` consultando a porta pública `CategoryHierarchyQueryPort.findSubcategoryIdsByParentId`, implementada por `CategoryHierarchyQueryAdapter`), evitando `JOIN` entre `transactions` e `categories` no repositório de transações e respeitando os limites entre módulos (`DT-01`). O payload de cada transação permanece plano (`categoryId`).

10. **`FK_categories_parent` com `ON DELETE NO ACTION`:**
    - A FK auto-referenciada usa `ON DELETE NO ACTION` em vez de `ON DELETE RESTRICT`.

11. **Integridade no banco, concorrência e versionamento de cache:**
    - A trigger `trg_categories_validate_hierarchy` (`validate_category_hierarchy()`) dispara em `BEFORE INSERT OR UPDATE OF parent_id, user_id, type, is_system, is_archived` utilizando `SELECT ... FOR SHARE` no registro pai. Além das invariantes estruturais (profundidade, ownership, tipo e imutabilidade estrutural), a trigger protege no PostgreSQL as regras de `is_archived` (impede arquivar pai com subcategoria ativa e impede criar ou reativar subcategoria ativa sob pai arquivado), protegendo inclusive janelas de rollback para o código legado `N` (cujo `ArchiveCategoryUseCase` não conhece subcategorias).
    - Casos de uso de mutação hierárquica executam em transação com locks `FOR UPDATE` ordenados deterministicamente por UUID (`id ASC`).
    - As chaves Redis de leitura/escrita do módulo foram versionadas para `categories:v2:*`, com invalidação executada somente após o commit da transação (sem escrita em cache dentro de `EntityManager` transacional); na janela de deploy/rollback, `invalidateUserCache` também executa `DEL` nas chaves legadas `categories:*` (`CacheKeys.categories.legacy.*`, sem nunca escrever nelas) para impedir que o Code N sirva dados desatualizados ou categorias já excluídas antes do TTL de 5 minutos.
    - **Nota operacional (`categories:v2:*` em rollback `N+1 -> N -> N+1`):** mantendo o padrão já adotado em `accounts:v2:*` (sem flush de cache no boot de `N+1`), caso ocorra um rollback `N+1 -> N` seguido de um re-deploy de `N+1` dentro da janela de TTL de 5 minutos, deve-se limpar as chaves `categories:v2:*` no Redis (ou aguardar a expiração do TTL de 5 minutos) antes de reativar `N+1`, pois mutações realizadas pelo código `N` não invalidam o namespace `categories:v2:*` e poderiam fazer o re-deploy de `N+1` ler snapshots `v2` desatualizados.
    - O `down()` da migration `1789200000000-AddCategorySubcategories` possui gate explícito no início (antes de qualquer `DROP`) que aborta o downgrade se existirem subcategorias (`parent_id IS NOT NULL`) ou duplicatas ativas em `(user_id, type, name)`, protegendo o schema contra falha parcial de recriação do índice legado (`23505`).

## Motivos

1. **Modelo único com `parent_id` vs. tabela separada de subcategorias:**
   - Uma tabela separada duplicaria FKs (`category_id` e `subcategory_id`) em `transactions` e em futuras evoluções (orçamentos, itens de NFC-e e recorrências), criando risco de estados inconsistentes.
   - Com `parent_id` na própria `categories`, promover ou rebaixar categorias preserva `id` e histórico sem migrar transações, mantendo queries simples sem CTE recursiva graças ao limite de 2 níveis.

2. **`ON DELETE NO ACTION` vs. `ON DELETE RESTRICT` na FK auto-referenciada:**
   - `categories.user_id` referencia `users.id` com `ON DELETE CASCADE`. No PostgreSQL, `ON DELETE RESTRICT` é verificado imediatamente linha a linha e aborta `DELETE FROM users` com erro `23503` se o cascade apagar a linha pai antes da filha.
   - `ON DELETE NO ACTION` posterga a verificação para o fim do statement: continua bloqueando com `23503` qualquer `DELETE FROM categories WHERE id = <pai>` com filhas, mas permite que `DELETE FROM users` remova pai e filhas no mesmo statement.

3. **Preservação do nome `UQ_categories_user_type_name_not_archived` com `NULLS NOT DISTINCT`:**
   - O código anterior (Code N) inspeciona o nome exato `UQ_categories_user_type_name_not_archived` ao capturar erros `23505`.
   - Recriar o índice com `(user_id, type, parent_id, name) NULLS NOT DISTINCT WHERE is_archived = false` mantendo o mesmo nome permite expandir o schema em uma única migration sem fase Contract posterior e sem quebrar instâncias Code N em deploy ou rollback.

4. **Lifecycle explícito sem cascata:**
   - Arquivar, desarquivar ou mesclar em cascata produziria efeitos colaterais silenciosos em massa sobre classificações e histórico financeiro do usuário. Bloqueios explícitos via códigos `PlatformErrors` tornam cada restrição previsível e acionável na interface.

5. **Concorrência (`FOR SHARE` na trigger + `FOR UPDATE` ordenado) e cache `v2` pós-commit:**
   - Sem locks ordenados por UUID e `FOR SHARE` no pai, operações paralelas cruzadas (ex.: rebaixar pai enquanto cria filha, ou arquivar pai enquanto cria/desarquiva filha) poderiam violar a profundidade de 2 níveis ou causar deadlocks; incluir `is_archived` na trigger também garante que código legado `N` em rollback (sem awareness de subcategorias) não consiga arquivar uma categoria pai que possua subcategorias ativas.
   - Versionar `categories:v2:*` isola leituras/escritas com `parentId` de instâncias legadas (`categories:*`) durante rolling deploy, invalidar chaves legadas `categories:*` via `DEL` em mutações evita servir dados obsoletos ou categorias excluídas ao Code N em caso de rollback antes do TTL de 5 minutos (mantendo o runbook de limpar `categories:v2:*` ou aguardar o TTL de 5 min em caso de rollback `N+1 -> N` seguido de re-deploy `N+1`), e invalidar somente após o commit evita envenenar o Redis em caso de rollback de transação.

6. **Resolução hierárquica de transações na aplicação via `CategoryHierarchyQueryPort` vs. `JOIN` em `TransactionRepository`:**
   - Consultar os IDs filhos via `CategoryHierarchyQueryPort` (exposto por `CategoriesCoreModule` via `CategoryHierarchyQueryAdapter`) em `ListTransactionsUseCase` e filtrar `category_id IN (...)` em `TransactionRepository` respeita os limites entre módulos (sem injetar `ICategoryRepository` diretamente em `transactions` e sem ampliar `DT-01`/`DT-02`) e aproveita o índice parcial existente `idx_transactions_category_date`.

## Integração de Lifecycle com Orçamentos Mensais (`budgets`)

Para preservar a invariante hierárquica dos orçamentos mensais ($\sum \text{childrenLimits} \le \text{parentLimit}$) e impedir órfãos ou desvios silenciosos durante operações de ciclo de vida de categorias, `CategoriesCoreModule` consome a porta `BudgetCategoryLifecyclePort` (exposta por `BudgetsCoreModule`) dentro da mesma transação PostgreSQL (`EntityManager`) com locks `FOR UPDATE` ordenados deterministicamente por UUID (`id ASC`).

As 4 regras de integração são:

1. **Arquivar categoria com orçamento (`PATCH /categories/:id/archive`):**
   - **Permitido** mesmo quando existem orçamentos vinculados na categoria (em meses passados, atual ou futuros), desde que respeitadas as regras normais de arquivamento de subcategorias (`CATEGORY_HAS_ACTIVE_SUBCATEGORIES`).
   - A partir do arquivamento (`isArchived = true`), os orçamentos daquela categoria tornam-se **somente leitura para criação e edição**: `POST /budgets` e `PATCH /budgets/:id` falham com `409 BUDGET_CATEGORY_ARCHIVED` (reforçado no banco pela trigger `trg_budgets_validate_integrity`).
   - Os orçamentos históricos permanecem visíveis em `GET /budgets`, `DELETE /budgets/:id` continua permitido para limpeza e `POST /budgets/copy` pula automaticamente a categoria com motivo `ARCHIVED_CATEGORY`.

2. **Delete simples de categoria com orçamento (`DELETE /categories/:id`):**
   - **Bloqueado com `409 CATEGORY_HAS_BUDGETS`** (`details: { budgetsCount }`) enquanto existir qualquer orçamento vinculado à categoria (em qualquer `yearMonth`), após validar `CATEGORY_HAS_SUBCATEGORIES` e `CATEGORY_HAS_TRANSACTIONS`.
   - Reforçado no PostgreSQL via `FK_budgets_category` com **`ON DELETE NO ACTION`**: qualquer `DELETE FROM categories` direto falha com SQLSTATE `23503`, mas a exclusão em cascata da conta (`DELETE FROM users`) apaga categorias e orçamentos atomicamente no mesmo statement.

3. **Delete com Merge (`POST /categories/:id/delete-with-merge`, `origem → destino`):**
   - Executado atomicamente no mesmo `EntityManager` com locks `FOR UPDATE` ordenados por UUID sobre `[sourceId, targetId]` (ou `[sourceId, targetId, target.parentId]` quando `target` for subcategoria).
   - Se a categoria `origem` possuir orçamentos, o backend avalia na ordem:
     - **Caso C — Conflito de mesmo mês (`409 CATEGORY_MERGE_BUDGET_CONFLICT`):** se existir qualquer `yearMonth` em que **ambas** (`origem` e `destino`) possuam orçamento simultaneamente, o merge é bloqueado retornando `details: { conflictingYearMonths }`. O backend **nunca** soma limites nem descarta orçamentos silenciosamente.
     - **Caso A — `destino` é Subcategoria (inclusive irmãs sob o mesmo Pai) (`409 CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`):** para cada `yearMonth` em que `origem` possui orçamento e `target.parentId` também possui orçamento, valida $\sum \text{childrenLimits}(\text{excluindo origem}) + \text{sourceBudget.limitCents} \le \text{targetParentBudget.limitCents}$. A exclusão de `origem` na soma evita dupla contagem quando `origem` e `destino` já são subcategorias irmãs sob o mesmo Pai. Em caso de violação, bloqueia com `details: { conflicts }`.
     - **Caso B — `destino` é Categoria Raiz com subcategorias orçadas (inclusive filha mesclada na própria Pai) (`409 CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`):** para cada `yearMonth` em que `origem` possui orçamento e `destino` já possui subcategorias orçadas (excluindo `origem` quando uma subcategoria está sendo mesclada na própria Categoria Pai), valida $\sum \text{budgetedChildren}(\text{destino}, \text{excluindo origem}) \le \text{sourceBudget.limitCents}$. Em caso de violação, bloqueia com `details: { conflicts }`.
   - Se não houver conflitos, todos os orçamentos da `origem` têm seu `category_id` movido atomicamente para `destino` antes da movimentação de transações e da exclusão de `origem`.

4. **Reorganização de `parentId` em `PATCH /categories/:id`:**
   - **Promover subcategoria para raiz (`parentId: null`):** sempre seguro para orçamentos (apenas desvincula a filha e libera espaço no teto da antiga Categoria Pai).
   - **Mover subcategoria para novo Pai ou rebaixar raiz sem filhas para subcategoria (`parentId: newParentId`):** para cada `yearMonth` em que **tanto** a categoria movida **quanto** `newParentId` possuam orçamento, o backend valida $\sum \text{existingBudgetedChildren}(\text{newParentId}) + \text{movedBudget.limitCents} \le \text{newParentBudget.limitCents}$. Se violar em qualquer mês, bloqueia com **`409 CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`** (`details: { conflicts }`), reforçado no PostgreSQL pela trigger `trg_categories_validate_budget_integrity`.

## Trade-offs e Riscos Aceitos

- **Profundidade travada em 2 níveis:** caso o produto decida suportar árvores N-níveis no futuro, será necessário remover a trava da trigger/domínio e adaptar consultas de árvore e expansão para busca recursiva.
- **Invalidação de cache em lote por usuário:** mutações hierárquicas invalidam as entradas de listagem e itens do usuário no Redis após o commit, priorizando consistência forte após escrita em troca de menor taxa de hit imediato após edições.
- **Ausência de cascata no arquivamento/exclusão de pais:** exige que o usuário ou o frontend trate as subcategorias antes de arquivar, deletar ou mesclar uma categoria raiz, compensado por códigos de erro granulares para guiar a interface.
