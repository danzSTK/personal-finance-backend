---
area: budgets
type: decision
status: current
related:
  - ../README.md
  - ../../categories/decisions/subcategories.md
  - ../../architecture/module-boundaries.md
  - ../../database/schema.md
  - ../../integrations/budgets/README.md
  - ../../specs/budgets/monthly-budgets/specs/decisions.md
---

# Orçamentos Mensais, Pacing e Saldo Livre (`Safe-to-Spend`)

Este documento consolida todas as decisões de produto, arquitetura, banco de dados e matemática numérica da entrega **V1 de Orçamentos Mensais (`budgets`)** (Issue `#159`), servindo como referência viva do módulo.

---

## Decisões Consolidadas (`DEC-001` a `DEC-012`)

### DEC-001 — Escopo V1 exclusivo para categorias `EXPENSE`, sem rollover e explícito por `year_month`

- **Decisão:** Orçamentos na V1 aplicam-se exclusivamente a categorias gerenciáveis (`isSystem = false`) e ativas (`isArchived = false`) de tipo `EXPENSE` (categoria raiz ou subcategoria). Cada orçamento é persistido explicitamente por competência `year_month` (`YYYY-MM`), sem rollover automático de sobras ou estouros entre meses.
- **Motivos:**
  - Teto de gasto (`EXPENSE`) tem semântica distinta de meta de receita (`INCOME`) ou meta de aporte (`INVESTMENT`).
  - Persistência explícita por `year_month` congela automaticamente o histórico: ajustar o teto de janeiro nunca distorce o fechamento de dezembro.
  - Evita complexidade de séries temporais recorrentes antes da validação do uso diário; a ergonomia da virada de mês é atendida pela cópia idempotente (`POST /budgets/copy`).
- **Impacto:** `UNIQUE (user_id, category_id, year_month)` na tabela `budgets` e validação de `type = 'EXPENSE'` + `is_system = false` tanto no domínio/aplicação quanto na trigger `trg_budgets_validate_integrity`.

### DEC-002 — Coluna aditiva `users.timezone` com catálogo IANA sob governança exclusiva do backend

- **Decisão:** Adicionar `timezone varchar(64) NOT NULL DEFAULT 'America/Sao_Paulo'` à tabela `users` na migration de Expand da feature, expor o campo em modo **somente leitura** em `GET /users/me` e manter o catálogo/allowlist oficial de fusos IANA (`SUPPORTED_USER_TIMEZONES` / `USER_TIMEZONE_CATALOG`) exclusivamente sob governança do backend. No banco, criar `CHK_users_timezone_format` (`^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+){0,2}$`) como `NOT VALID` na migration de Expand, com validação posterior (`VALIDATE CONSTRAINT`) em transação/migration separada (`DB-COMPAT-004` em [`docs/architecture/compatibility.md`](../../architecture/compatibility.md)), em vez de uma lista `IN (...)` rígida.
- **Motivos:**
  - Determinar `"hoje"` em UTC faria o dia e o mês virarem às 21h de Brasília (em 31/12 às 21:30 BRT, o painel `Safe-to-Spend` de dezembro encerraria 3 horas antes da virada real do mês).
  - Manter a allowlist no backend impede que clientes enviem strings arbitrárias; quando a futura tela de preferências permitir edição, o frontend apenas selecionará opções servidas pelo backend.
  - Criar `CHK_users_timezone_format` como `NOT VALID` executa em $O(1)$ (metadata-only) sem full-table scan sob `ACCESS EXCLUSIVE` em `users` já populada, protegendo imediatamente todos os novos `INSERT`/`UPDATE`; a validação posterior (`ALTER TABLE "users" VALIDATE CONSTRAINT "CHK_users_timezone_format"`) roda sob `SHARE UPDATE EXCLUSIVE` sem bloquear leituras ou escritas.
  - O `CHECK` sintático no banco evita novas migrations ao ampliar o catálogo IANA no backend, enquanto a leitura defensiva (`resolveSupportedUserTimezone`) aplica fallback seguro para `'America/Sao_Paulo'` inclusive em payloads legados do cache Redis `users:id:*` durante rollout N/N+1.
- **Impacto:** `User`, `UserOrmEntity`, `UserMapper`, `CachedUserRepository` e `UserProfileResponseDto` passam a carregar `timezone` com compatibilidade total para instâncias antigas (`DB-COMPAT-004`).

### DEC-003 — `FK_budgets_category` com `ON DELETE NO ACTION` e índice líder em `category_id`

- **Decisão:** Definir `FK_budgets_category` (`budgets.category_id -> categories.id`) com `ON DELETE NO ACTION` (em vez de `ON DELETE RESTRICT`) e criar o índice composto `idx_budgets_category_user_month (category_id, user_id, year_month)` com `category_id` na posição líder.
- **Motivos:**
  - No PostgreSQL, `ON DELETE RESTRICT` verifica linha a linha imediatamente e aborta `DELETE FROM users` em cascata com SQLSTATE `23503` se `categories` for excluída antes de `budgets` durante o cascade. Com `ON DELETE NO ACTION`, a verificação é postergada para o fim do statement: `DELETE FROM categories` direto continua bloqueado com `23503`, enquanto `DELETE FROM users` apaga usuário, categorias e orçamentos atomicamente.
  - O índice com `category_id` líder cobre a FK (evitando sequential scan em `budgets` ao deletar categorias) e acelera as consultas de lifecycle e triggers.
- **Impacto:** Integridade referencial preservada sem quebrar exclusão em cascata de conta de usuário.

### DEC-004 — Arquitetura modular acíclica (`BudgetsCoreModule` → `CategoriesCoreModule` ← `BudgetsModule`)

- **Decisão:** Dividir o módulo seguindo o padrão `FiscalNotesCoreModule` em [module-boundaries.md](../../architecture/module-boundaries.md):
  - `BudgetsCoreModule` encapsula `BudgetOrmEntity`, `IBudgetRepository` (`BudgetRepository`) e exporta `BudgetCategoryLifecyclePort` (`BudgetCategoryLifecycleAdapter`), **sem** importar `CategoriesCoreModule`, `AccountsCoreModule` ou `TransactionsModule`.
  - `CategoriesCoreModule` importa `BudgetsCoreModule` para validar e mover orçamentos dentro do mesmo `EntityManager` transacional em `DeleteCategoryUseCase`, `DeleteCategoryWithMergeUseCase` e `UpdateCategoryUseCase`, e exporta `CategoryBudgetLockQueryPort` (`CategoryBudgetLockQueryAdapter`) para encapsular consultas e locks `FOR UPDATE` de categorias e pais.
  - `BudgetsModule` importa `BudgetsCoreModule` e `CategoriesCoreModule`, consumindo exclusivamente `CategoryBudgetLockQueryPort` (zero acesso direto a `ICategoryRepository`) em `CreateBudgetUseCase`, `UpdateBudgetUseCase` e `CopyBudgetsUseCase`, além de expor `BudgetsController`, os demais casos de uso de `budgets` e o repositório de leitura CQRS `BudgetOverviewQueryRepository`.
- **Motivos:** Elimina ciclos de dependência (zero `forwardRef()`), preserva fronteiras estritas entre bounded contexts e garante atomicidade transacional no lifecycle compartilhado.
- **Impacto:** Grafo de módulos estritamente acíclico (`ApiModule` importa `BudgetsModule`).

### DEC-005 — Sem cache Redis em `budgets` na V1

- **Decisão:** Não introduzir camada de cache Redis para `GET /budgets` na V1; executar consultas SQL agregadas em tempo real via `BudgetOverviewQueryRepository`.
- **Motivos:**
  - O painel `Safe-to-Spend` depende simultaneamente de mutações em `accounts`, `transactions` (`EFFECTIVE` e `PENDING`), `categories` e `budgets`. Cachear esse read-model exigiria invalidação cross-module em toda escrita de transações, contas e categorias, aumentando o risco de leitura financeira obsoleta (*stale cache*).
  - Seguindo o padrão já validado por `AccountBalanceRepository`, as queries reutilizam índices parciais existentes (`idx_transactions_user_date_id`, `idx_transactions_user_status_date`, `idx_transactions_category_date`) e o novo `idx_budgets_user_month`.
- **Impacto:** Leitura sempre consistente com o último commit no PostgreSQL; estratégia de cache poderá ser avaliada em etapa futura com base em telemetria real.

### DEC-006 — Aritmética inteira em centavos + `BigInt` para Pacing e regras explícitas de arredondamento

- **Decisão:**
  1. Todos os valores monetários são manipulados exclusivamente em centavos inteiros (`bigint` no PostgreSQL, `number` validado por `Number.isSafeInteger()` no TypeScript).
  2. A classificação de Pacing (`EXCEEDED`, `LIMIT_REACHED`, `WARNING`, `ON_TRACK`) usa multiplicação cruzada inteira com `BigInt`, nunca ponto flutuante (`float`) nem razões pré-arredondadas.
  3. `dailyAllowanceCents` usa piso conservador (`Math.floor(remainingCents / remainingDays)`).
  4. `averageTicketCents` usa arredondamento para o centavo mais próximo (`Math.round(consumedTotalCents / transactionCount)`).
  5. `timeElapsedRatio` e `consumedRatio` são arredondados para 4 casas decimais apenas na serialização JSON (`Math.round((num / den) * 10000) / 10000`).
- **Motivos:** Elimina erros de representação binária IEEE-754 (como `0.1 + 0.2 === 0.30000000000000004`), previne overflow acima de `2^53 - 1` nas multiplicações cruzadas e garante que gastar `dailyAllowanceCents` por dia nos dias restantes nunca ultrapasse `remainingCents`.
- **Impacto:** Resultados determinísticos e auditáveis ao centavo em qualquer escala monetária.

### DEC-007 — `GET /budgets` unificado (`budget.overview`) com projeção mínima embutida de `category`

- **Decisão:** Retornar em uma única requisição `GET /budgets?yearMonth=YYYY-MM` o objeto `budget.overview` contendo `calendar`, `summary` discriminado (`budget.summary.current`, `budget.summary.past` ou `budget.summary.future`) e `items[]` hierárquicos, onde cada item embute uma projeção mínima de exibição da categoria (`id`, `displayName`, `colorToken`, `iconKey`, `isArchived`, `parent`). Subcategorias orçadas cuja Categoria Pai não possui orçamento no mês são retornadas diretamente no nível superior de `items[]` (com `category.parent` preenchido e `subcategories: []`).
- **Motivos:**
  - Evita o problema de "categoria sem nome" no frontend quando um orçamento referencia uma categoria arquivada ou fora da página atual de `GET /categories`.
  - Não acopla o DTO de gestão completo de `categories`: a projeção é montada via `JOIN` leve de leitura em `BudgetOverviewQueryRepository`.
  - Evita objetos pai artificiais com valores nulos para subcategorias orçadas sem orçamento na Pai.
- **Impacto:** Uma única chamada hidrata todo o painel mensal de orçamentos e `Safe-to-Spend`.

### DEC-008 — Meses passados editáveis no backend (proteção visual na UX) e categorias arquivadas somente leitura em `budgets`

- **Decisão:**
  - **Competências passadas:** `POST /budgets`, `PATCH /budgets/:id` e `DELETE /budgets/:id` permanecem permitidos para qualquer `yearMonth` válido (`PAST`, `CURRENT` ou `FUTURE`). A trava visual contra edições acidentais em meses fechados é responsabilidade da UX do frontend.
  - **Categorias arquivadas:** `POST /budgets` e `PATCH /budgets/:id` são bloqueados com `409 BUDGET_CATEGORY_ARCHIVED`, enquanto `DELETE /budgets/:id` permanece permitido e `POST /budgets/copy` pula automaticamente a categoria com `ARCHIVED_CATEGORY`.
- **Motivos:** Manter consistência com `transactions` para correções retroativas sem criar becos sem saída operacionais; impedir novos tetos em categorias desativadas ao mesmo tempo em que permite limpar orçamentos antigos para destravar exclusão simples ou merge.
- **Impacto:** Flexibilidade para ajustes históricos e lifecycle limpo sem estados irrecuperáveis.

### DEC-009 — `POST /budgets/copy` pula conflitos hierárquicos com relatório detalhado e processa Pais antes de Filhas

- **Decisão:** Na cópia de `sourceYearMonth` para `targetYearMonth`, processar primeiro os orçamentos de **Categorias Raiz** (ordenados por `categoryId ASC`) e depois os de **Subcategorias** (`categoryId ASC`). Ao encontrar categoria arquivada (`ARCHIVED_CATEGORY`), orçamento já existente no destino (`ALREADY_EXISTS`) ou conflito hierárquico (`PARENT_LIMIT_EXCEEDED` / `LIMIT_BELOW_SUBCATEGORIES_SUM`), pular apenas o item conflitante, continuar copiando os demais itens válidos e retornar `200 OK` com `budget.copy_result`.
- **Motivos:** Abortar a cópia inteira por causa de um único orçamento editado manualmente no destino prejudicaria a experiência do usuário; ordenar Pais antes de Filhas garante que uma Pai vinda da origem já esteja registrada antes da validação de suas Filhas.
- **Impacto:** Cópia parcial segura, idempotente (nunca sobrescreve tetos existentes no destino) e altamente transparente para a UI.

### DEC-010 — Serialização de concorrência por lock `FOR UPDATE` na família de categorias + triggers de defesa em profundidade

- **Decisão:** Todas as transações que mutam `budgets` ou alteram a hierarquia ligada a orçamentos (`POST /budgets`, `PATCH /budgets/:id`, `POST /budgets/copy`, `PATCH /categories/:id` com mudança de `parentId` e `POST /categories/:id/delete-with-merge`) adquirem locks `FOR UPDATE` em `categories` (incluindo a Categoria Pai da família) em **ordem estrita crescente de UUID (`ORDER BY id ASC`)** antes de ler ou gravar `budgets`. Como segunda linha de defesa no PostgreSQL, `trg_budgets_validate_integrity` e `trg_categories_validate_budget_integrity` aplicam o mesmo lock e validam todas as invariantes no banco.
- **Motivos:** Sob `READ COMMITTED`, `FOR SHARE` na Categoria Pai não impediria *write-skew* quando duas requisições concorrentes inserissem orçamentos em subcategorias irmãs simultaneamente; o lock `FOR UPDATE` na família serializa a família específica sem bloquear outros usuários, e a ordenação por `id ASC` elimina deadlocks por inversão de lock.
- **Impacto:** Integridade garantida sob concorrência real no PostgreSQL 16.

### DEC-011 — Modelo transparente de `CREDIT_CARD` e exclusão de `TRANSFER` `PENDING` no `Safe-to-Spend` da V1

- **Decisão:**
  1. Despesas `EXPENSE` lançadas em contas `CREDIT_CARD` consomem o orçamento da categoria normalmente, mas contas `CREDIT_CARD` não entram em `operationalBalanceCents` nem em `pendingExpensesCents` na V1.
  2. `pendingExpensesCents` e `pendingIncomeCents` consideram estritamente `type = 'EXPENSE'` e `type = 'INCOME'` com `status = 'PENDING'` em contas operacionais elegíveis (`BANK` / `CASH`, `is_archived = false`, `include_in_total = true`), excluindo `TRANSFER` e `ADJUSTMENT` `PENDING` na V1.
  3. No resumo `PAST`, todos os totais monetários agregados usam apenas os envelopes de topo ($E_{\text{top}}$), enquanto `budgetsCount` e `exceededBudgetsCount` contabilizam todos os orçamentos exibidos na competência (pais + subcategorias).
- **Motivos:** Preserva fechamento exato e auditável de todas as equações exibidas na tela (`committedTotalCents === pendingExpensesCents + unspentBudgetsCents` e `safeToSpendCents === operationalBalanceCents - committedTotalCents`) sem números ocultos, e mantém `exceededBudgetsCount` alinhado aos badges vermelhos de `EXCEEDED` visíveis nos cards.
- **Impacto:** Ressalva documentada explicitamente até a chegada do módulo dedicado de faturas de cartão de crédito.

### DEC-012 — `CHECK` de `year_month` bloqueia ano `0000` (`^[1-9][0-9]{3}-(0[1-9]|1[0-2])$`)

- **Decisão:** Adotar a expressão regular `^[1-9][0-9]{3}-(0[1-9]|1[0-2])$` no domínio, nos DTOs e na constraint `CHK_budgets_year_month` do PostgreSQL, rejeitando ano `0000`.
- **Motivos:** No PostgreSQL, o ano `0000` é inválido no tipo `date` (`'0000-01-01'::date` dispara `ERROR 22008: date/time field value out of range`). Exigir o primeiro dígito `[1-9]` evita erros `500` em consultas analíticas sem restringir anos legítimos (`1000` a `9999`).
- **Impacto:** Proteção garantida em todas as camadas (DTO, domínio e PostgreSQL).

---

## Fórmulas Matemáticas e Precisão Numérica

### 1. Calendário e Competência (`BudgetCalendarCalculator`)

Dado o instante atual `now` convertido para o fuso horário civil `user.timezone` (allowlist backend-owned com fallback `'America/Sao_Paulo'`):

- `referenceDate` (`YYYY-MM-DD`): data civil de `"hoje"` em `user.timezone`.
- `currentYearMonth` (`YYYY-MM`): `referenceDate.slice(0, 7)`.
- `yearMonth` (`YYYY-MM`): competência consultada (default `currentYearMonth` quando omitida).
- `daysInMonth`: dias exatos do mês no calendário gregoriano (`28`, `29`, `30` ou `31`, respeitando anos bissextos).
- `monthStart` = `${yearMonth}-01` e `monthEnd` = `${yearMonth}-${daysInMonth}`.
- `periodType`:
  - `'CURRENT'` se `yearMonth === currentYearMonth`;
  - `'PAST'` se `yearMonth < currentYearMonth`;
  - `'FUTURE'` se `yearMonth > currentYearMonth`.
- `dayOfMonth`:
  - `CURRENT`: dia civil de `referenceDate` (`1..daysInMonth`);
  - `PAST`: `daysInMonth`;
  - `FUTURE`: `0`.
- `remainingDays`:
  - `CURRENT`: `daysInMonth - dayOfMonth + 1` (inclui o dia de hoje; sempre $\ge 1$, sendo `1` no último dia do mês);
  - `PAST` ou `FUTURE`: `0`.
- `timeElapsedRatio` (apenas exibição):
  $$\text{timeElapsedRatio} = \frac{\text{Math.round}\left(\frac{\text{dayOfMonth}}{\text{daysInMonth}} \times 10000\right)}{10000}$$

> **Regra crítica:** `timeElapsedRatio` arredondado **nunca** participa da classificação de Pacing.

---

### 2. Consumo de Cada Orçamento (`BudgetOverviewItem`)

Para um orçamento de categoria $C$ na competência $M$ (`[monthStart, monthEnd]`):

- **Conjunto de transações elegíveis $T(C, M)$:** todas as linhas em `transactions` com:
  - `user_id = $userId`
  - `deleted_at IS NULL`
  - `type = 'EXPENSE'`
  - `status IN ('EFFECTIVE', 'PENDING')`
  - `date >= monthStart AND date <= monthEnd`
  - **Todas as contas** do usuário (`BANK`, `CASH`, `CREDIT_CARD`, `INVESTMENT`, inclusive arquivadas e `include_in_total = false`), pois qualquer despesa na categoria consome seu teto.
  - **Escopo hierárquico:**
    - Se $C$ é **Categoria Raiz (`parent_id IS NULL`)**: `category_id = C.id` **OU** `category_id IN (todas as subcategorias de C do mesmo userId — ativas, arquivadas, com ou sem orçamento próprio)`.
    - Se $C$ é **Subcategoria (`parent_id IS NOT NULL`)**: `category_id = C.id`.

- **Fórmulas por item (em centavos inteiros):**
  - `spentEffectiveCents` $= \sum_{t \in T(C, M),\, t.\text{status}=\text{EFFECTIVE}} t.\text{amountCents}$
  - `committedPendingCents` $= \sum_{t \in T(C, M),\, t.\text{status}=\text{PENDING}} t.\text{amountCents}$
  - `consumedTotalCents` $= \text{spentEffectiveCents} + \text{committedPendingCents}$
  - `remainingCents` $= \max(0,\ \text{limitCents} - \text{consumedTotalCents})$
  - `exceededCents` $= \max(0,\ \text{consumedTotalCents} - \text{limitCents})$
  - **Identidade algébrica garantida:** $\text{remainingCents} - \text{exceededCents} = \text{limitCents} - \text{consumedTotalCents}$, sendo impossível ambos serem $> 0$ ao mesmo tempo.
  - `consumedRatio` (exibição, 4 casas): $\text{Math.round}\left(\frac{\text{consumedTotalCents}}{\text{limitCents}} \times 10000\right) / 10000$
  - `transactionCount` $= |T(C, M)|$ (quantidade total de despesas `EFFECTIVE + PENDING`).
  - `averageTicketCents` (**arredondamento simétrico `Math.round`**):
    $$\text{averageTicketCents} = \begin{cases} 0 & \text{se } \text{transactionCount} = 0 \\ \text{Math.round}\left(\frac{\text{consumedTotalCents}}{\text{transactionCount}}\right) & \text{se } \text{transactionCount} > 0 \end{cases}$$
  - `dailyAllowanceCents` (**piso conservador `Math.floor`**):
    $$\text{dailyAllowanceCents} = \begin{cases} \text{Math.floor}\left(\frac{\text{remainingCents}}{\text{remainingDays}}\right) & \text{se } \text{periodType} = \text{CURRENT} \\ \text{null} & \text{se } \text{periodType} \in \{\text{PAST}, \text{FUTURE}\} \end{cases}$$
    *Por que `Math.floor` vs `Math.round`?* Para uma meta diária acionável, o piso garante que $\text{dailyAllowanceCents} \times \text{remainingDays} \le \text{remainingCents}$ sempre (ex.: restando `1000` centavos em `3` dias, `Math.floor(1000 / 3) = 333` e $333 \times 3 = 999 \le 1000$; `Math.round` daria `334` e $334 \times 3 = 1002 > 1000$, induzindo estouro). Já `averageTicketCents` é uma métrica estatística descritiva, onde `Math.round` evita viés sistemático para baixo.
  - **Alocação interna (somente Categoria Raiz):**
    - Raiz: `subcategoriesAllocatedCents` $= \sum_{s \in \text{budgetedChildren}(C, M)} s.\text{limitCents}$; `subcategoriesUnallocatedCents` $= \text{limitCents} - \text{subcategoriesAllocatedCents} \ge 0$.
    - Subcategoria: ambos `null`, e `subcategories = []`.

---

### 3. Prova da Aritmética Inteira com `BigInt` para Pacing (`BudgetPacingCalculator`)

A classificação de `status` segue ordem estrita de precedência utilizando exclusivamente inteiros `BigInt`:

Sejam:
- $c = \text{BigInt}(\text{consumedTotalCents})$
- $L = \text{BigInt}(\text{limitCents}) > 0$
- $d = \text{BigInt}(\text{dayOfMonth})$
- $D = \text{BigInt}(\text{daysInMonth}) > 0$

1. **`EXCEEDED`:**
   $$c > L$$
2. **`LIMIT_REACHED`:**
   $$c === L$$
   *(Cravou exatos 100% — evita falso alarme de `WARNING` ou `EXCEEDED` em contas fixas pagas no dia 1 do mês, como aluguel ou internet.)*
3. **`WARNING`:**
   - **Condição W1 (limiar $\ge 80\%$ — vale em `CURRENT`, `PAST` e `FUTURE`):**
     $$\frac{c}{L} \ge \frac{80}{100} \iff c \times 100n \ge L \times 80n$$
   - **OU Condição W2 (queima acelerada — vale SOMENTE em `CURRENT`):**
     - Piso mínimo de $30\%$:
       $$c \times 100n \ge L \times 30n$$
     - **E** ritmo de consumo $\ge$ fração de tempo decorrido + $20$ pontos percentuais:
       $$\frac{c}{L} \ge \frac{d}{D} + \frac{20}{100} \iff \frac{c}{L} \ge \frac{d \times 100 + 20 \times D}{100 \times D} \iff c \times D \times 100n \ge L \times (d \times 100n + 20n \times D)$$
4. **`ON_TRACK`:** todos os demais casos.

#### Prova concreta da falha IEEE-754 (`0.1 + 0.2 === 0.30000000000000004`) no dia 3 de 30 dias

Considere:
- `daysInMonth` $D = 30$, `dayOfMonth` $d = 3$ (portanto $\text{timeElapsed} = \frac{3}{30} = 0.1$);
- `limitCents` $L = 10000$ (R$ 100,00);
- `consumedTotalCents` $c = 3000$ (R$ 30,00 — exatamente $30\%$, igual a $10\% + 20\text{pp}$).

- **Com ponto flutuante IEEE-754 (ERRADO):**
  - `consumedRatio = 3000 / 10000 = 0.3`
  - `timeElapsedRatio = 3 / 30 = 0.1`
  - `timeElapsedRatio + 0.2 = 0.1 + 0.2 = 0.30000000000000004`
  - A comparação `0.3 >= 0.30000000000000004` avalia para **`false`**, classificando erroneamente como `ON_TRACK`!
- **Com multiplicação cruzada em `BigInt` (EXATO):**
  - Piso $30\%$: `3000n * 100n = 300000n >= 10000n * 30n = 300000n` → **`true`**
  - Ritmo acelerado:
    - Lado esquerdo: `3000n * 30n * 100n = 9000000n`
    - Lado direito: `10000n * (3n * 100n + 20n * 30n) = 10000n * (300n + 600n) = 10000n * 900n = 9000000n`
    - `9000000n >= 9000000n` → **`true`** → **`WARNING`**!
  - Além disso, `BigInt` suporta valores até `Number.MAX_SAFE_INTEGER` ($9 \times 10^{15}$) multiplicados por $3100$ ($\approx 2.8 \times 10^{19} > 2^{53} - 1$) sem perder um único bit de precisão.

---

### 4. Envelopes de Topo ($E_{\text{top}}$) e Resumos por Competência

Define-se o conjunto de **envelopes de topo** $E_{\text{top}}(M)$ na competência $M$ como:
1. todos os orçamentos de **Categorias Raiz** em $M$; **MAIS**
2. todos os orçamentos de **Subcategorias** em $M$ cuja Categoria Pai **não** possui orçamento em $M$.

Todos os totalizadores monetários do resumo (`summary`) iteram **exclusivamente** sobre $E_{\text{top}}(M)$, garantindo **zero dupla contagem** entre uma Categoria Pai e suas Subcategorias filhas.

#### 4.1 `CURRENT` — `budget.summary.current` (`Safe-to-Spend`)

- **Contas Operacionais Elegíveis ($A_{\text{op}}$):** `account_type IN ('BANK', 'CASH')`, `is_archived = false`, `include_in_total = true`.
- **Contas de Reserva Elegíveis ($A_{\text{res}}$):** `account_type = 'INVESTMENT'`, `is_archived = false`, `include_in_total = true`.
- Contas `CREDIT_CARD`, arquivadas ou com `include_in_total = false` **não** entram em $A_{\text{op}}$ nem em $A_{\text{res}}$.
- **Fórmulas:**
  - `operationalBalanceCents`: saldo `EFFECTIVE` agregado de $A_{\text{op}}$ (mesma fórmula canônica de `AccountBalanceRepository`, `deleted_at IS NULL`).
  - `reserveBalanceCents`: saldo `EFFECTIVE` agregado de $A_{\text{res}}$ (apenas informativo; nunca compõe `safeToSpendCents`).
  - `totalBudgetedCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{limitCents}$
  - `unspentBudgetsCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{remainingCents}$
  - `pendingExpensesCents` $= \sum$ `amountCents` de `EXPENSE` `PENDING` (`deleted_at IS NULL`) em $A_{\text{op}}$ com `date <= monthEnd` *(cobre o mês corrente e pendências atrasadas ainda em aberto)*.
  - `committedTotalCents` $= \text{pendingExpensesCents} + \text{unspentBudgetsCents}$
  - `safeToSpendCents` $= \text{operationalBalanceCents} - \text{committedTotalCents}$ *(pode ser negativo; nunca sofre clamp para `0`)*.
  - `pendingIncomeCents` $= \sum$ `amountCents` de `INCOME` `PENDING` (`deleted_at IS NULL`) em $A_{\text{op}}$ com `date <= monthEnd`.
  - `projectedSafeToSpendCents` $= \text{safeToSpendCents} + \text{pendingIncomeCents}$ *(receitas `PENDING` ficam isoladas aqui e nunca inflacionam `safeToSpendCents`)*.

> **Por que não há dupla contagem em `pendingExpensesCents + unspentBudgetsCents`?**
> Quando uma despesa `PENDING` de valor $X$ é registrada em conta $A_{\text{op}}$ dentro de uma categoria orçada com folga $\ge X$:
> - `pendingExpensesCents` sobe $+X$;
> - `consumedTotalCents` do orçamento sobe $+X$, logo `remainingCents` (`unspentBudgetsCents`) cai $-X$;
> - Logo `committedTotalCents` $= (+X) + (-X) = 0$ de variação! Se a pendência estiver em categoria **sem** orçamento, apenas `pendingExpensesCents` sobe $+X$ e `safeToSpendCents` cai $-X$ (o compromisso continua protegido).

#### 4.2 `PAST` — `budget.summary.past` (Fechamento Histórico)

- Não consulta saldos atuais de `accounts` (o saldo de hoje não distorce o fechamento de meses anteriores).
- **Totais monetários (calculados sobre $E_{\text{top}}(M)$):**
  - `totalBudgetedCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{limitCents}$
  - `totalSpentEffectiveCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{spentEffectiveCents}$
  - `totalCommittedPendingCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{committedPendingCents}$
  - `totalConsumedCents` $= \text{totalSpentEffectiveCents} + \text{totalCommittedPendingCents}$
  - `totalRemainingCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{remainingCents}$
  - `totalExceededCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{exceededCents}$
  - `netVarianceCents` $= \text{totalBudgetedCents} - \text{totalConsumedCents} = \text{totalRemainingCents} - \text{totalExceededCents}$ *(positivo = economia líquida; negativo = estouro líquido)*.
- **Contadores (calculados sobre TODOS os orçamentos configurados no mês — pais + subcategorias):**
  - `budgetsCount`: quantidade total de orçamentos no mês.
  - `exceededBudgetsCount`: quantidade total de orçamentos com `status === 'EXCEEDED'`.
  - *Distinção importante:* se `Alimentação` (`limit = 500`, `consumed = 400`, `ON_TRACK`) contém a subcategoria `Energéticos` (`limit = 50`, `consumed = 70`, `EXCEEDED`), os totais monetários vêm apenas do envelope de topo `Alimentação` (`totalRemainingCents = 100`, `totalExceededCents = 0`), enquanto `budgetsCount = 2` e `exceededBudgetsCount = 1` refletem o card vermelho visível na tela.

#### 4.3 `FUTURE` — `budget.summary.future` (Planejamento)

- `totalBudgetedCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{limitCents}$
- `unspentBudgetsCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{remainingCents}$ *(já desconta despesas `PENDING` agendadas dentro de `[monthStart, monthEnd]`)*
- `pendingExpensesCents`: soma de `EXPENSE` `PENDING` (`deleted_at IS NULL`) em $A_{\text{op}}$ **estritamente** com `date >= monthStart AND date <= monthEnd` *(sem carregar pendências atrasadas de hoje)*.
- `plannedOutflowCents` $= \text{pendingExpensesCents} + \text{unspentBudgetsCents}$ *(sem dupla contagem)*.
- `pendingIncomeCents`: soma de `INCOME` `PENDING` (`deleted_at IS NULL`) em $A_{\text{op}}$ com `date >= monthStart AND date <= monthEnd`.
- `plannedBalanceCents` $= \text{pendingIncomeCents} - \text{plannedOutflowCents}$ *(pode ser negativo)*.

---

### 5. Ressalva Transparente sobre `CREDIT_CARD` e Exclusão de `TRANSFER` `PENDING` na V1

- **`CREDIT_CARD`:** Uma despesa `EXPENSE` lançada em conta `CREDIT_CARD` entra normalmente no consumo do orçamento da categoria (`spentEffectiveCents` / `committedPendingCents`), reduzindo `remainingCents` e `unspentBudgetsCents`. Entretanto, contas `CREDIT_CARD` não entram em `operationalBalanceCents` nem em `pendingExpensesCents` na V1. Isso garante coerência aritmética absoluta entre os números da tela (`unspentBudgetsCents === SUM(topLevelEnvelopes.remainingCents)`). A compensação automática por fatura consolidada pertence ao futuro módulo de faturas de cartão.
- **`TRANSFER` e `ADJUSTMENT` `PENDING`:** Apenas transações `EXPENSE` e `INCOME` com `status = 'PENDING'` em $A_{\text{op}}$ compõem `pendingExpensesCents` e `pendingIncomeCents` na V1.

---

### 6. Tabela Prática Passo a Passo do `Safe-to-Spend` (6 Passos)

**Cenário base (valores em centavos e em reais):**
- Contas operacionais ($A_{\text{op}}$): `150000` (R$ 1.500,00) `EFFECTIVE`.
- Conta reserva ($A_{\text{res}}$ / `INVESTMENT`): `20000` (R$ 200,00) `EFFECTIVE`.
- Orçamentos no mês atual: `Alimentação` = `50000` (R$ 500,00) e `Lazer` = `20000` (R$ 200,00) → `totalBudgetedCents = 70000` (R$ 700,00).
- Pendências iniciais em $A_{\text{op}}$: Aluguel (sem orçamento) = `12000` `PENDING` + Mercado (em `Alimentação`) = `8000` `PENDING` → `pendingExpensesCents = 20000` (R$ 200,00).
- Receita `PENDING` em $A_{\text{op}}$: Salário/freelance = `40000` (R$ 400,00) → isolada em `pendingIncomeCents` e refletida apenas em `projectedSafeToSpendCents`.

| Passo | Ação Executada | `operationalBalanceCents` | `reserveBalanceCents` | `pendingExpensesCents` | `unspentBudgetsCents` | `committedTotalCents` | `safeToSpendCents` | `projectedSafeToSpendCents` | Invariante Observada |
| :---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **1** | **Estado inicial** (80,00 `PENDING` em Alimentação + 120,00 Aluguel `PENDING`) | `150000` (R$ 1.500,00) | `20000` (R$ 200,00) | `20000` (R$ 200,00) | `62000` (R$ 620,00) | `82000` (R$ 820,00) | **`68000`** (R$ 680,00) | **`108000`** (R$ 1.080,00) | Receita `PENDING` (+400,00) não infla `safeToSpendCents`; reserva (200,00) separada. |
| **2** | **Gasto `EFFECTIVE` de R$ 100,00 (`10000`)** em `Alimentação` (dentro do teto) | `140000` (R$ 1.400,00) | `20000` (R$ 200,00) | `20000` (R$ 200,00) | `52000` (R$ 520,00) | `72000` (R$ 720,00) | **`68000`** (R$ 680,00) | **`108000`** (R$ 1.080,00) | Saldo cai `10000`, orçamento restante cai `10000` → **Saldo Livre inalterado**. |
| **3** | **Pagamento do Mercado `PENDING` (`8000` `PENDING -> EFFECTIVE`)** | `132000` (R$ 1.320,00) | `20000` (R$ 200,00) | `12000` (R$ 120,00) | `52000` (R$ 520,00) | `64000` (R$ 640,00) | **`68000`** (R$ 680,00) | **`108000`** (R$ 1.080,00) | Saldo cai `8000`, `pendingExpenses` cai `8000`, `unspent` não muda → **Saldo Livre inalterado**. |
| **4** | **Lançamento de `PENDING` de R$ 50,00 (`5000`)** dentro de `Lazer` | `132000` (R$ 1.320,00) | `20000` (R$ 200,00) | `17000` (R$ 170,00) | `47000` (R$ 470,00) | `64000` (R$ 640,00) | **`68000`** (R$ 680,00) | **`108000`** (R$ 1.080,00) | `pendingExpenses` sobe `5000`, `unspentBudgets` cai `5000` → **zero dupla contagem**. |
| **5** | **Estouro de +R$ 30,00 (`3000`)** em `Lazer` (`18000` `EFFECTIVE` + `5000` `PENDING` = `23000` > `20000`) | `114000` (R$ 1.140,00) | `20000` (R$ 200,00) | `17000` (R$ 170,00) | `32000` (R$ 320,00) | `49000` (R$ 490,00) | **`65000`** (R$ 650,00) | **`105000`** (R$ 1.050,00) | `Lazer` tinha `15000` restante; gastar `18000` reduz `unspent` em `15000` e `saldo` em `18000` → **Saldo Livre cai exatamente `3000`**. |
| **6** | **Transferência `EFFECTIVE` de R$ 200,00 (`20000`)** de $A_{\text{op}}$ para `INVESTMENT` ($A_{\text{res}}$) | `94000` (R$ 940,00) | `40000` (R$ 400,00) | `17000` (R$ 170,00) | `32000` (R$ 320,00) | `49000` (R$ 490,00) | **`45000`** (R$ 450,00) | **`85000`** (R$ 850,00) | Dinheiro investido sai do saldo operacional livre (`-20000`) e vai para a reserva (`+20000`). |

*(Nota sobre déficit: quando `committedTotalCents > operationalBalanceCents`, `safeToSpendCents` retorna valor negativo exato — ex.: `-50000` — sem clamp para `0`, indicando o déficit a cobrir com o saldo atual ou com `pendingIncomeCents` em `projectedSafeToSpendCents`.)*

---

## Trade-offs e Riscos Aceitos

- **Sem cache Redis na V1:** prioriza consistência imediata após qualquer transação ou ajuste de orçamento em troca de executar queries agregadas diretamente no PostgreSQL (mitigado por índices compostos parciais e skip da query de consumo quando o mês não tem orçamentos).
- **Edição retroativa liberada na API:** exige atenção na UX do frontend para sinalizar meses passados fechados, evitando exclusões ou alterações acidentais sem bloquear correções legítimas.
- **Compensação de `CREDIT_CARD` adiada para módulo de faturas:** documentada explicitamente nos contratos de resposta e nos guias de integração para evitar expectativa incorreta sobre compras no crédito no `Safe-to-Spend`.
