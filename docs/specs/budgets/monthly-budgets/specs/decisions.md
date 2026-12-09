---
area: budgets
type: spec-decisions
status: current
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
  - ../../../../database/schema.md
  - ../../../../database/migration-rollout.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../categories/decisions/subcategories.md
---

# Decisions — Orçamentos Mensais, Pacing e Saldo Livre (`Safe-to-Spend`)

Este documento registra as decisões de produto (Notion `Orçamentos e Saldo Livre (Pacing) — Danfy`, 03/12/2026) e as decisões técnicas, arquiteturais e numéricas fechadas na etapa de Spec (08/12/2026).

---

## DEC-001 — Escopo V1 exclusivo para categorias `EXPENSE`, sem rollover e explícito por `year_month`

Status: accepted

Decision:
Na V1, orçamentos aplicam-se exclusivamente a categorias gerenciáveis e ativas de tipo `EXPENSE` (raiz ou subcategoria), persistidos explicitamente por competência `year_month` (`YYYY-MM`), sem rollover automático de sobras ou estouros entre meses.

Reason:
- Teto de gasto é semanticamente distinto de meta de receita (`INCOME`) ou aporte (`INVESTMENT`).
- Persistência explícita por mês congela o histórico automaticamente (ajustar janeiro nunca distorce dezembro).
- Evita complexidade de séries temporais/recorrência antes de validar o uso real diário; a ação `POST /budgets/copy` resolve a ergonomia da virada de mês.

Impact:
Tabela `budgets` possui `UNIQUE (user_id, category_id, year_month)` e validação `type = 'EXPENSE'` + `is_system = false` no domínio e na trigger PostgreSQL.

---

## DEC-002 — Coluna aditiva `users.timezone` com catálogo IANA sob governança exclusiva do backend

Status: accepted

Decision:
Adicionar a coluna `timezone varchar(64) NOT NULL DEFAULT 'America/Sao_Paulo'` à tabela `users` na própria migration de Expand desta feature, expô-la em modo leitura em `GET /users/me`, e manter o catálogo oficial de tokens IANA válidos (`SUPPORTED_USER_TIMEZONES`) sob governança exclusiva do backend. No banco, criar `CHK_users_timezone_format` (formato sintático IANA seguro) como `NOT VALID` na migration de Expand com validação posterior (`VALIDATE CONSTRAINT`) em transação/migration separada (`DB-COMPAT-004`), em vez de uma lista `IN (...)` engessada.

Reason:
- Usar UTC para definir `"hoje"` faria o mês e o dia virarem às 21h de Brasília (no dia 31 às 21:30, o painel de `Safe-to-Spend` do mês atual sumiria 3 horas antes de o mês acabar).
- Guardar o fuso por usuário já deixa o domínio pronto para a futura tela de preferências sem retrabalho no módulo `budgets`.
- Manter o catálogo/allowlist no backend garante que o frontend nunca envie strings arbitrárias (na futura tela de preferências o frontend apenas escolherá entre tokens fornecidos pelo backend).
- Criar `CHK_users_timezone_format` como `NOT VALID` evita full-table scan sob `ACCESS EXCLUSIVE` em `users` já populada durante o deploy e protege imediatamente todos os novos `INSERT`/`UPDATE`; a validação posterior (`VALIDATE CONSTRAINT`) roda sob `SHARE UPDATE EXCLUSIVE` sem bloquear escritas (`DB-COMPAT-004`).
- Usar `CHECK` sintático no banco (e allowlist no backend) evita migrations desnecessárias ao expandir o catálogo de fusos no futuro e mantém rollback 100% seguro, enquanto `CachedUserRepository` aplica fallback para `DEFAULT_USER_TIMEZONE` em payloads legados (`DB-COMPAT-004`).

Impact:
`User`, `UserOrmEntity`, `UserMapper`, `CachedUserRepository` (com fallback `cached.timezone ?? DEFAULT_USER_TIMEZONE`), `UserProfileResponseDto` e `GET /users/me` recebem `timezone`, com rastreamento em `DB-COMPAT-004` (`docs/architecture/compatibility.md`).

---

## DEC-003 — `FK_budgets_category` com `ON DELETE NO ACTION` e índice líder em `category_id`

Status: accepted

Decision:
Definir `FK_budgets_category` (`budgets.category_id -> categories.id`) com `ON DELETE NO ACTION` (em vez de `ON DELETE RESTRICT`) e criar índice composto `idx_budgets_category_user_month (category_id, user_id, year_month)` com `category_id` como coluna líder.

Reason:
- Segue exatamente o mesmo aprendizado validado na Issue `#158` (`FK_categories_parent`): no PostgreSQL, `ON DELETE RESTRICT` falha linha a linha durante `DELETE FROM users` em cascata se `categories` for removido antes de `budgets`. Com `ON DELETE NO ACTION`, qualquer `DELETE FROM categories` direto continua falhando com SQLSTATE `23503`, enquanto `DELETE FROM users` apaga `budgets` e `categories` atomicamente no mesmo statement.
- O índice com `category_id` líder evita seq scan em `budgets` ao validar `FK_budgets_category` durante exclusão de categorias, além de acelerar consultas de lifecycle (`hasBudgets`, `moveBudgets`) e a trigger de validação.

Impact:
Compatível com `docs/database/review-guidelines.md` (FK indexada + cascade seguro por `users`).

---

## DEC-004 — Arquitetura modular acíclica (`BudgetsCoreModule` → `CategoriesCoreModule` ← `BudgetsModule`)

Status: accepted

Decision:
Estruturar o novo módulo seguindo o padrão `FiscalNotesCoreModule` documentado em `docs/architecture/module-boundaries.md` (§5):
- `BudgetsCoreModule`: registra `BudgetOrmEntity`, `BudgetRepository` (`IBudgetRepository`) e exporta `BudgetCategoryLifecyclePort` (sem importar `CategoriesCoreModule` nem `AccountsCoreModule`).
- `CategoriesCoreModule`: importa `BudgetsCoreModule` para injetar `BudgetCategoryLifecyclePort` em `DeleteCategoryUseCase`, `DeleteCategoryWithMergeUseCase` e `UpdateCategoryUseCase` dentro do mesmo `EntityManager` transacional.
- `BudgetsModule`: importa `BudgetsCoreModule` e `CategoriesCoreModule`, expondo `BudgetsController`, os casos de uso de orçamento e `BudgetOverviewQueryRepository`.

Reason:
Elimina qualquer dependência circular entre `categories` e `budgets` (zero `forwardRef`), preserva encapsulamento estrito de domínio e mantém as regras transacionais de lifecycle atômicas no mesmo `EntityManager`.

Impact:
Zero dependência circular; `ApiModule` importa `BudgetsModule` e `ENTITIES` registra `BudgetOrmEntity`.

---

## DEC-005 — Sem cache Redis em `budgets` na V1

Status: accepted

Decision:
Não adicionar camada de cache Redis para `GET /budgets` na V1; executar consultas SQL agregadas diretamente sobre `accounts`, `transactions` e `budgets`.

Reason:
- O painel `Safe-to-Spend` depende em tempo real de `accounts`, `transactions` (`EFFECTIVE` e `PENDING`), `categories` e `budgets`, sofrendo mutação a cada lançamento financeiro.
- Semelhante a `AccountBalanceRepository` (`GET /accounts/summary`), as consultas SQL agregadas aproveitam os índices já existentes em `transactions` (`idx_transactions_user_date_id`, `idx_transactions_user_status_date`, `idx_transactions_category_date`) com baixa latência e zero risco de cache stale cross-module.
- Um estudo dedicado de estratégia de cache será conduzido posteriormente em escala.

Impact:
Menor superfície de risco de inconsistência financeira; arquitetura mais simples de auditar.

---

## DEC-006 — Aritmética inteira em centavos + `BigInt` para classificação de Pacing e regras explícitas de arredondamento

Status: accepted

Decision:
1. Todos os valores monetários são manipulados como inteiros em centavos (`bigint` no PostgreSQL, `number` validado via `Number.isSafeInteger` no TypeScript).
2. A classificação de Pacing (`EXCEEDED`, `LIMIT_REACHED`, `WARNING`, `ON_TRACK`) utiliza exclusivamente multiplicação cruzada inteira com `BigInt`, nunca valores de razão arredondados nem aritmética `float`.
3. `dailyAllowanceCents` usa piso conservador (`Math.floor(remainingCents / remainingDays)`).
4. `averageTicketCents` usa arredondamento para o centavo mais próximo (`Math.round(consumedTotalCents / transactionCount)`).
5. `timeElapsedRatio` e `consumedRatio` são arredondados para 4 casas decimais exclusivamente na serialização JSON.

Reason:
- Em IEEE-754 float, `0.1 + 0.2 === 0.30000000000000004`: no dia 3 de um mês de 30 dias (`timeElapsed = 3/30 = 0.1`), um orçamento com exatamente 30% consumido falharia na comparação `0.30 >= 0.1 + 0.2`! Com `BigInt`, $3000 \times 30 \times 100 \ge 10000 \times (3 \times 100 + 20 \times 30)$ é matematicamente exato e imune a overflow de `2^53 - 1`.
- Usar `Math.floor` em `dailyAllowanceCents` garante que gastar a cota diária todos os dias restantes nunca exceda `remainingCents` (`floor(1000 / 3) * 3 = 999 <= 1000`).
- Usar `Math.round` em `averageTicketCents` evita viés sistemático para baixo em uma métrica puramente estatística.

Impact:
Zero bugs de fronteira numérica ou drift de ponto flutuante.

---

## DEC-007 — `GET /budgets` unificado (`budget.overview`) com projeção mínima embutida de `category`

Status: accepted

Decision:
Retornar em uma única chamada `GET /budgets?yearMonth=YYYY-MM` o objeto `budget.overview` contendo `calendar`, `summary` discriminado (`budget.summary.current` | `budget.summary.past` | `budget.summary.future`) e `items[]` hierárquicos, onde cada item inclui `categoryId` e uma projeção mínima de exibição `category: { id, displayName, colorToken, iconKey, isArchived, parent }`.

Reason:
- `GET /budgets` é um read-model de dashboard: incluir a projeção mínima de categoria evita o problema de "categoria sem nome" quando categorias arquivadas ou fora da página 1 não estão no cache padrão de `GET /categories` no frontend.
- Não cria dependência circular nem duplicação de domínio: a consulta usa um JOIN leve de leitura no `BudgetOverviewQueryRepository` sobre os metadados de exibição já existentes em `categories`, sem acoplar o DTO completo de gestão de `categories`.
- Subcategorias orçadas sem orçamento na Pai aparecem diretamente em `items[]` com `category.parent` preenchido (evitando objetos pai fictícios nulos).

Impact:
Uma única requisição hidrata toda a tela de orçamentos + Safe-to-Spend no frontend, mesmo com categorias arquivadas.

---

## DEC-008 — Meses passados editáveis no backend (proteção visual na UX) e categorias arquivadas somente leitura em `budgets`

Status: accepted

Decision:
- **Meses passados:** `POST /budgets`, `PATCH /budgets/:id` e `DELETE /budgets/:id` permanecem permitidos para qualquer `yearMonth` válido no backend; a proteção contra cliques acidentais em meses fechados fica na camada de UX do frontend.
- **Categorias arquivadas:** `POST /budgets` e `PATCH /budgets/:id` são bloqueados (`409`); `DELETE /budgets/:id` permanece permitido; `POST /budgets/copy` pula automaticamente categorias arquivadas.

Reason:
- Permitir ajuste retroativo no backend mantém consistência com `transactions` e evita travar correções de fechamento ou resoluções de conflito de merge em meses passados.
- Tornar categorias arquivadas somente leitura em `budgets` impede mutação de tetos em categorias desativadas, mas liberar `DELETE` permite limpar orçamentos para viabilizar deleção simples ou merge de categoria.

Impact:
API flexível sem becos sem saída operacionais.

---

## DEC-009 — `POST /budgets/copy` pula conflitos hierárquicos com relatório detalhado e processa Pais antes de Filhas

Status: accepted

Decision:
Na operação `POST /budgets/copy`, ordenar os itens da origem com **Categorias Raiz primeiro** e **Subcategorias depois**; ao encontrar categoria arquivada, orçamento já existente no destino ou violação de `sum(childrenLimits) <= parentLimit` no destino, **pular apenas o item conflitante**, continuar copiando os demais itens válidos e retornar `budget.copy_result` com contadores discriminados (`copiedCount`, `skippedExistingCount`, `skippedArchivedCount`, `skippedConflictCount`) e listas `copied[]` e `skipped[]` com motivo e mensagem clara.

Reason:
- Abortar toda a cópia mensal por causa de 1 único orçamento editado manualmente no mês destino gera péssima UX; pular apenas o item conflitante e explicar exatamente o porquê permite que o usuário aproveite 95% da cópia imediatamente e ajuste apenas a exceção.
- Copiar Pais antes de Filhas garante que, quando ambos vêm da origem, a Pai já exista no destino antes de validar suas Filhas.

Impact:
Operação idempotente, parcial segura e altamente observável no frontend.

---

## DEC-010 — Serialização de concorrência por lock `FOR UPDATE` na família de categorias + triggers de defesa em profundidade

Status: accepted

Decision:
Todas as escritas que afetam a invariante `sum(childrenLimits) <= parentLimit` (`POST /budgets`, `PATCH /budgets/:id`, `POST /budgets/copy`, `PATCH /categories/:id` com mudança de `parentId` e `POST /categories/:id/delete-with-merge`) devem adquirir lock `FOR UPDATE` nas linhas envolvidas da tabela `categories` (em particular a Categoria Raiz da família) em **ordem estrita crescente de UUID (`ORDER BY id ASC`)** antes de ler/gravar `budgets`. Como segunda linha de defesa, duas triggers PostgreSQL (`trg_budgets_validate_integrity` e `trg_categories_validate_budget_integrity`) aplicam o mesmo lock `FOR UPDATE` na família e validam todas as invariantes no banco.

Reason:
- Sob `READ COMMITTED` no PostgreSQL, `FOR SHARE` na Categoria Pai NÃO impede write-skew entre duas transações simultâneas inserindo orçamentos em duas subcategorias irmãs (ambas leriam a soma anterior e estourariam o teto juntas).
- Lock `FOR UPDATE` na Categoria Raiz da família serializa exatamente as operações concorrentes daquela família sem bloquear famílias distintas ou outros usuários.
- Ordenar sempre por `id ASC` elimina deadlocks por inversão de lock entre transações concorrentes.

Impact:
Garantia determinística contra write-skew e deadlocks, validada por testes de concorrência real no PostgreSQL 16.

---

## DEC-011 — Modelo transparente de `CREDIT_CARD` e exclusão de `TRANSFER` `PENDING` no `Safe-to-Spend` da V1

Status: accepted

Decision:
1. Despesas `EXPENSE` em contas `CREDIT_CARD` consomem o orçamento da categoria normalmente, mas `CREDIT_CARD` não entra em `operationalBalanceCents` nem em `pendingExpensesCents`.
2. `pendingExpensesCents` e `pendingIncomeCents` consideram estritamente `type = 'EXPENSE'` e `type = 'INCOME'` com `status = 'PENDING'` em contas operacionais ativas (`BANK`/`CASH`, `include_in_total = true`), excluindo `TRANSFER` e `ADJUSTMENT` na V1.
3. No resumo `PAST`, os totais monetários (`totalBudgetedCents`, `totalConsumedCents`, `totalRemainingCents`, `totalExceededCents`, `netVarianceCents`) somam apenas envelopes de topo (`E_top`), enquanto `budgetsCount` e `exceededBudgetsCount` contabilizam todos os orçamentos exibidos (pais + subcategorias).

Reason:
- Garante que cada total monetário exibido na tela fecha ao centavo (`unspentBudgetsCents === SUM(topLevelEnvelopes.remainingCents)`, `committedTotalCents === pendingExpensesCents + unspentBudgetsCents`, `safeToSpendCents === operationalBalanceCents - committedTotalCents`), sem números "mágicos" invisíveis.
- Mantém `exceededBudgetsCount` coerente com os badges vermelhos de `EXCEEDED` que o usuário vê nos cards (incluindo subcategorias estouradas).
- Faturas de cartão de crédito terão tratamento dedicado quando o módulo de faturas for desenhado.

Impact:
Fórmulas auditáveis e transparentes, explicitamente documentadas em `docs/budgets/decisions/` e no Swagger.

---

## DEC-012 — `CHECK` de `year_month` bloqueia ano `0000` (`^[1-9][0-9]{3}-(0[1-9]|1[0-2])$`)

Status: accepted

Decision:
Usar a regex `^[1-9][0-9]{3}-(0[1-9]|1[0-2])$` tanto na constraint `CHK_budgets_year_month` do PostgreSQL quanto na validação de domínio/DTO, em vez de `^[0-9]{4}-(0[1-9]|1[0-2])$`.

Reason:
No PostgreSQL, o ano `0000` não é válido para o tipo `date` (`'0000-01-01'::date` lança `ERROR 22008: date/time field value out of range`). Exigir primeiro dígito `[1-9]` impede qualquer crash em conversões de data na camada de consulta analítica sem restringir anos históricos ou futuros legítimos.

Impact:
Zero risco de `500` por `yearMonth = '0000-01'` em queries SQL.
