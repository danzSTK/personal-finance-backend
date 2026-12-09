---
area: budgets
type: spec-requirements
status: current
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../database/schema.md
  - ../../../../database/migration-rollout.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../categories/decisions/subcategories.md
  - ../../../../integrations/accounts/account-summary.md
  - ../../../../integrations/users/get-me.md
---

# Requirements — Orçamentos Mensais, Pacing e Saldo Livre (`Safe-to-Spend`)

## Objetivo

Permitir que o usuário defina orçamentos mensais (`yearMonth` em `YYYY-MM`) por categoria ou subcategoria de despesa (`EXPENSE`), acompanhe em tempo real o consumo realizado (`EFFECTIVE`) e agendado (`PENDING`), avalie o ritmo de consumo (**Pacing** em 4 estados + cota diária + frequência) com precisão matemática absoluta, copie seu planejamento entre meses de forma idempotente e visualize no painel mensal quanto do saldo operacional em conta já está comprometido vs. quanto é **Livre de Verdade (`Safe-to-Spend`)**, sem dupla contagem entre `PENDING`, envelopes hierárquicos (`Pai`/`Filha`) e contas de reserva (`INVESTMENT`).

## Contexto e Fontes

- **Issue GitHub:** `#159`
- **Dependência prévia concluída:** `#158` (`Subcategorias em 2 níveis (N1)`, mergeada em `develop`)
- **Documento de produto (Notion):** `Orçamentos e Saldo Livre (Pacing) — Danfy` (`42bc334a-ab3e-81c1-8370-c56813c4b07e`, decisões 1–11 fechadas em 03/12/2026 + refinamentos técnicos de 08/12/2026)
- **Schema atual:** `docs/database/schema.md`
- **Política de rollout de banco:** `docs/database/migration-rollout.md`
- **Fronteiras entre módulos:** `docs/architecture/module-boundaries.md`
- **Referência de saldo agregado:** `api/src/modules/accounts/infrastructure/persistence/account-balance.repository.ts`

Esta entrega corresponde à **Etapa 2** da evolução de planejamento financeiro da Danfy.

## Escopo (In Scope)

- **Timezone por usuário (`users.timezone`):**
  - Coluna aditiva `users.timezone` (`varchar(64) NOT NULL DEFAULT 'America/Sao_Paulo'`) usada para determinar `"hoje"` (`referenceDate`), `currentYearMonth`, `dayOfMonth` e `remainingDays` sem distorção de virada em UTC.
  - Catálogo/allowlist oficial de tokens IANA mantido exclusivamente sob governança do backend (preparando a fundação para uma futura tela de preferências onde o frontend apenas selecionará opções fornecidas pelo backend).
  - Exposição somente leitura do campo `timezone` em `GET /users/me`.
- **CRUD de orçamentos mensais (`budgets`):**
  - `POST /budgets` — criar orçamento mensal para categoria raiz ou subcategoria `EXPENSE` ativa e gerenciável;
  - `PATCH /budgets/:id` — atualizar `limitCents` de orçamento de categoria ativa;
  - `DELETE /budgets/:id` — excluir orçamento (inclusive de categoria arquivada e de qualquer competência);
  - `POST /budgets/copy` — copiar orçamentos de `sourceYearMonth` para `targetYearMonth` de forma idempotente, pulando arquivadas, já existentes e conflitos hierárquicos com relatório detalhado;
  - `GET /budgets?yearMonth=YYYY-MM` — consulta unificada mensal (`budget.overview`) retornando `calendar`, `summary` discriminado (`CURRENT` / `PAST` / `FUTURE`) e `items[]` hierárquicos com projeção mínima embutida da categoria (`id`, `displayName`, `colorToken`, `iconKey`, `isArchived`, `parent`).
- **Motor matemático e analítico exato:**
  - Composição `EFFECTIVE` + `PENDING` por orçamento (com agregação da subárvore inteira na Categoria Pai);
  - Cálculo exato do `Safe-to-Spend` (`CURRENT`), Fechamento Histórico (`PAST`) e Planejamento (`FUTURE`) sem dupla contagem;
  - Classificação de Pacing em 4 estados (`EXCEEDED`, `LIMIT_REACHED`, `WARNING`, `ON_TRACK`) via aritmética inteira com `BigInt` (zero drift de ponto flutuante), `dailyAllowanceCents`, `transactionCount` e `averageTicketCents`.
- **Lifecycle integrado `categories` ↔ `budgets`:**
  - Arquivar categoria (permitido; orçamentos viram somente leitura em `POST`/`PATCH`, `DELETE` permitido, `copy` pula);
  - Delete simples de categoria (bloqueado se houver qualquer orçamento vinculado);
  - Delete com Merge (`origem → destino`) movendo orçamentos sem conflito e bloqueando conflito de mesmo mês ou violação de `sum(childrenLimits) <= parentLimit` em qualquer direção (destino subcategoria ou destino raiz com filhas orçadas);
  - Reorganizar `parentId` em `PATCH /categories/:id` validando `sum(childrenLimits) <= parentLimit` em todos os `yearMonth` em que categoria movida e novo Pai possuam orçamento.
- **Blindagem de banco, testes e documentação viva:**
  - Migration aditiva (Expand puro), locks transacionais `FOR UPDATE` em ordem determinística, triggers no PostgreSQL (`budgets` e `categories`);
  - Testes unitários, E2E HTTP e integração real com PostgreSQL 16 (incluindo concorrência, precisão numérica e triggers);
  - Documentação viva completa em `docs/budgets/decisions/`, `docs/categories/decisions/`, `docs/database/schema.md`, `docs/integrations/budgets/`, `docs/integrations/users/` e Swagger/OpenAPI detalhado em PT-BR para todos os campos.

## Fora de Escopo (Out of Scope)

- Orçamentos recorrentes automáticos com override mensal (evolução futura sobre a V1).
- Rollover automático de sobra ou estouro entre meses.
- Orçamentos ou metas para categorias de `INCOME` ou `INVESTMENT`.
- Metas / Caixinhas virtuais carimbadas dentro de uma conta (`goals`).
- Endpoint/fluxo de alteração de `users.timezone` pelo usuário (a coluna e o catálogo backend-owned nascem prontos; a edição pelo usuário fica em feature dedicada de preferências).
- Cache Redis para o módulo `budgets` (estudo de cache dedicado será feito em etapa futura).
- Alertas proativos em background (e-mail/push/worker) — na V1 o Pacing é calculado sob demanda na leitura.
- Faturas de cartão de crédito (`CREDIT_CARD` invoices) e compensação automática de compras no cartão no `Safe-to-Spend`.
- Rateio de transações ou itens de NFC-e em múltiplas subcategorias (Etapa 3) e recorrências/parcelamentos (Etapa 4).

---

## Regras de Negócio e Especificação Matemática

### RN-01 — Escopo de Categoria Elegível para Orçamento

- **WHEN** o usuário criar (`POST /budgets`) ou editar (`PATCH /budgets/:id`) um orçamento,
  **THE SYSTEM SHALL** exigir que a categoria vinculada:
  1. pertença ao mesmo `userId` autenticado;
  2. seja gerenciável pelo usuário (`isSystem = false` e não técnica: rejeita `TRANSFER` e `ADJUSTMENT`);
  3. possua `type = 'EXPENSE'` (rejeita `INCOME` e `INVESTMENT`);
  4. esteja ativa (`isArchived = false`).
- **WHEN** a categoria for arquivada (`isArchived = true`),
  **THE SYSTEM SHALL** bloquear `POST /budgets` e `PATCH /budgets/:id` com conflito estruturado (`409`), mantendo `DELETE /budgets/:id` permitido e preservando os orçamentos existentes visíveis em `GET /budgets`.

### RN-02 — Competência (`yearMonth`), Limite (`limitCents`) e Flexibilidade Temporal

- **WHEN** um orçamento for criado ou consultado,
  **THE SYSTEM SHALL** validar `yearMonth` no formato estrito `YYYY-MM` com ano entre `1000` e `9999` e mês entre `01` e `12` (`^[1-9][0-9]{3}-(0[1-9]|1[0-2])$`), impedindo valores inválidos como `0000-01`, `2026-13` ou `2026-1`.
- **WHEN** um orçamento for criado ou editado,
  **THE SYSTEM SHALL** exigir `limitCents` inteiro estritamente positivo (`1 <= limitCents <= Number.MAX_SAFE_INTEGER`).
- **THE SYSTEM SHALL** garantir unicidade por `(userId, categoryId, yearMonth)`.
- **THE SYSTEM SHALL** permitir `POST /budgets`, `PATCH /budgets/:id` e `DELETE /budgets/:id` para qualquer competência válida (`PAST`, `CURRENT` ou `FUTURE`), mantendo consistência com o módulo `transactions` para correções retroativas e destravamento de merges. *(A proteção visual contra edição acidental de meses fechados é responsabilidade da UX do frontend.)*
- **THE SYSTEM SHALL NOT** aplicar rollover automático de sobras ou estouros entre meses. Editar o limite de um mês nunca altera outros meses.

### RN-03 — Timezone por Usuário (`users.timezone`) e Calendário da Competência

- **THE SYSTEM SHALL** persistir `users.timezone` com valor padrão `'America/Sao_Paulo'`.
- **THE SYSTEM SHALL** manter exclusivamente no backend o catálogo/allowlist oficial de tokens IANA válidos (`SUPPORTED_USER_TIMEZONES`). Caso algum registro contenha valor fora do catálogo em leitura defensiva, o sistema faz fallback seguro para `'America/Sao_Paulo'`.
- **WHEN** `GET /budgets` for chamado sem o query param `yearMonth`,
  **THE SYSTEM SHALL** assumir o `currentYearMonth` calculado a partir do instante atual convertido para `user.timezone`.
- Para a competência consultada `yearMonth = YYYY-MM`, sendo `referenceDate` (`YYYY-MM-DD`) a data de `"hoje"` em `user.timezone` e `currentYearMonth = referenceDate.slice(0, 7)`:
  - `daysInMonth`: número exato de dias do mês calendário (`28`, `29`, `30` ou `31`, respeitando anos bissextos via calendário gregoriano UTC);
  - `monthStart = YYYY-MM-01`, `monthEnd = YYYY-MM-<daysInMonth>`;
  - `periodType`:
    - `'CURRENT'` se `yearMonth === currentYearMonth`;
    - `'PAST'` se `yearMonth < currentYearMonth`;
    - `'FUTURE'` se `yearMonth > currentYearMonth`;
  - `dayOfMonth`:
    - `CURRENT`: dia do mês de `referenceDate` (`1..daysInMonth`);
    - `PAST`: `daysInMonth`;
    - `FUTURE`: `0`;
  - `remainingDays`:
    - `CURRENT`: `daysInMonth - dayOfMonth + 1` (inclui o dia atual; sempre `>= 1`, inclusive no último dia do mês onde `remainingDays = 1`);
    - `PAST`: `0`;
    - `FUTURE`: `0`;
  - `timeElapsedRatio`:
    - valor matemático exato: $\frac{\text{dayOfMonth}}{\text{daysInMonth}}$ (`0` em `FUTURE`, `1` em `PAST`);
    - serialização JSON: arredondado para 4 casas decimais (`Math.round((dayOfMonth / daysInMonth) * 10000) / 10000`). **O valor arredondado NUNCA pode ser usado na classificação de Pacing (ver RN-09).**

### RN-04 — Hierarquia de Orçamentos e Bloqueio Estrito (`sum(childrenLimits) <= parentLimit`)

- O usuário pode configurar orçamento em qualquer combinação no mesmo `yearMonth`:
  1. somente na **Categoria Pai**;
  2. somente em **Subcategorias** (uma ou mais);
  3. na **Categoria Pai E em Subcategorias** simultaneamente.
- **Invariante Hierárquica Obrigatória:**
  Sempre que uma Categoria Pai $P$ possuir orçamento $L_P$ no mês $M$, a soma dos limites das suas subcategorias orçadas no mesmo mês $M$ **DEVE** satisfazer:
  $$\sum_{c \in \text{budgetedChildren}(P, M)} L_c \le L_P$$
- **WHEN** o usuário criar ou aumentar orçamento de uma subcategoria cuja Pai possui orçamento em $M$, e a nova soma ultrapassar $L_P$,
  **THE SYSTEM SHALL** bloquear a operação com `409` (`BUDGET_PARENT_LIMIT_EXCEEDED`), retornando nos `details` os valores exatos em centavos (`parentCategoryId`, `parentLimitCents`, `currentChildrenSumCents`, `requestedLimitCents`, `availableForChildrenCents`).
- **WHEN** o usuário criar ou reduzir orçamento de uma Categoria Pai em $M$ para um valor inferior à soma atual de suas subcategorias orçadas em $M$,
  **THE SYSTEM SHALL** bloquear a operação com `409` (`BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM`), retornando nos `details` (`childrenSumCents`, `requestedLimitCents`, `deficitCents`).
- **Métricas de alocação interna da Pai:**
  - Para orçamento de **Categoria Pai** (`parentId = null`):
    - `subcategoriesAllocatedCents` = soma de `limitCents` das subcategorias orçadas no mesmo `yearMonth` (`0` se nenhuma);
    - `subcategoriesUnallocatedCents` = `limitCents - subcategoriesAllocatedCents` (garantido `>= 0`).
  - Para orçamento de **Subcategoria** (`parentId != null`):
    - `subcategoriesAllocatedCents = null`;
    - `subcategoriesUnallocatedCents = null`;
    - `subcategories = []`.

### RN-05 — Consumo de Cada Orçamento (`EFFECTIVE` + `PENDING` + Subárvore Completa)

Para um orçamento da categoria $C$ na competência $M$ (`[monthStart, monthEnd]`):

- **Conjunto de transações elegíveis $T(C, M)$:**
  Todas as transações da tabela `transactions` tais que:
  - `user_id = $userId`
  - `deleted_at IS NULL`
  - `type = 'EXPENSE'`
  - `status IN ('EFFECTIVE', 'PENDING')`
  - `date >= monthStart AND date <= monthEnd`
  - **Contas:** **TODAS** as contas do usuário (incluindo `BANK`, `CASH`, `CREDIT_CARD`, `INVESTMENT`, `include_in_total = false` e contas arquivadas), pois toda despesa real ou agendada naquela categoria consome seu teto.
  - **Escopo de categoria:**
    - Se $C$ é **Raiz (`parent_id IS NULL`)**: `category_id = C.id` **OU** `category_id IN (todas as subcategorias de C do mesmo userId, ativas OU arquivadas, com OU sem orçamento próprio)`.
    - Se $C$ é **Subcategoria (`parent_id IS NOT NULL`)**: `category_id = C.id`.
- **Fórmulas exatas (em centavos inteiros):**
  - `spentEffectiveCents` $= \sum_{t \in T(C, M),\, t.\text{status}=\text{EFFECTIVE}} t.\text{amountCents}$
  - `committedPendingCents` $= \sum_{t \in T(C, M),\, t.\text{status}=\text{PENDING}} t.\text{amountCents}$
  - `consumedTotalCents` $= \text{spentEffectiveCents} + \text{committedPendingCents}$
  - `remainingCents` $= \max(0,\, \text{limitCents} - \text{consumedTotalCents})$
  - `exceededCents` $= \max(0,\, \text{consumedTotalCents} - \text{limitCents})$
  - **Identidade algébrica garantida:** $\text{remainingCents} - \text{exceededCents} = \text{limitCents} - \text{consumedTotalCents}$, e nunca ambos são simultaneamente $> 0$.
  - `consumedRatio`:
    - valor exato: $\frac{\text{consumedTotalCents}}{\text{limitCents}}$ (`limitCents > 0`);
    - serialização JSON: `Math.round((consumedTotalCents / limitCents) * 10000) / 10000` (4 casas decimais).
  - `transactionCount` $= |T(C, M)|$ (quantidade total de despesas `EFFECTIVE + PENDING`).
  - `averageTicketCents`:
    - se `transactionCount === 0`: `0`;
    - se `transactionCount > 0`: `Math.round(consumedTotalCents / transactionCount)` (centavo mais próximo da média aritmética).
  - `dailyAllowanceCents`:
    - se `periodType === 'CURRENT'`: `Math.floor(remainingCents / remainingDays)` (**piso conservador obrigatório**: garante que gastar `dailyAllowanceCents` por dia nos `remainingDays` restantes nunca exceda `remainingCents`; se `remainingCents === 0`, resulta `0`);
    - se `periodType === 'PAST'` ou `'FUTURE'`: `null`.

### RN-06 — Regra Anti-Dupla Contagem de Envelopes Hierárquicos (`Top-Level Envelopes`)

Define-se o conjunto de **envelopes de topo** $E_{\text{top}}(M)$ na competência $M$ como:
- todos os orçamentos de **Categorias Raiz** em $M$; **MAIS**
- todos os orçamentos de **Subcategorias** em $M$ cuja Categoria Pai **NÃO** possua orçamento em $M$.

- **THE SYSTEM SHALL** calcular **todos** os totalizadores monetários agregados do resumo (`totalBudgetedCents`, `unspentBudgetsCents`, e no `PAST`: `totalSpentEffectiveCents`, `totalCommittedPendingCents`, `totalConsumedCents`, `totalRemainingCents`, `totalExceededCents`, `netVarianceCents`) **exclusivamente** sobre $E_{\text{top}}(M)$, garantindo **zero dupla contagem** entre Categoria Pai e Subcategorias.
- Na árvore retornada em `items[]`:
  - cada orçamento de Categoria Raiz aparece no nível superior contendo suas subcategorias orçadas aninhadas em `subcategories[]`;
  - cada orçamento de Subcategoria cuja Pai **não** tem orçamento em $M$ aparece diretamente no nível superior de `items[]` (com `category.parent` preenchido e `subcategories: []`), sem criar pai fictício nulo.

### RN-07 — Segregação de Contas e Fórmula Exata do `Safe-to-Spend` (`periodType = 'CURRENT'`)

Para a competência atual (`yearMonth === currentYearMonth`):

1. **Contas Operacionais Elegíveis ($A_{\text{op}}$):** contas do usuário com `is_archived = false`, `include_in_total = true` e `account_type IN ('BANK', 'CASH')`.
2. **Contas de Reserva Elegíveis ($A_{\text{res}}$):** contas do usuário com `is_archived = false`, `include_in_total = true` e `account_type = 'INVESTMENT'`.
3. **Saldos `EFFECTIVE` (mesma fórmula canônica de `AccountBalanceRepository`):**
   - `operationalBalanceCents`: soma do saldo `EFFECTIVE` das contas em $A_{\text{op}}$ (`initial_balance_cents + EFFECTIVE INCOME + EFFECTIVE TRANSFER IN + EFFECTIVE ADJUSTMENT INCREASE - EFFECTIVE EXPENSE - EFFECTIVE TRANSFER OUT - EFFECTIVE ADJUSTMENT DECREASE`, `deleted_at IS NULL`).
   - `reserveBalanceCents`: soma do saldo `EFFECTIVE` das contas em $A_{\text{res}}$ (exibido como dado informativo separado; **nunca** entra em `safeToSpendCents`).
   - Contas `CREDIT_CARD`, arquivadas ou com `include_in_total = false` **nunca** entram em `operationalBalanceCents` nem em `reserveBalanceCents`.
4. **Pendências Operacionais até o fim do mês (`date <= monthEnd`):**
   - `pendingExpensesCents`: soma de `amount_cents` das transações com `user_id = $userId`, `deleted_at IS NULL`, `type = 'EXPENSE'`, `status = 'PENDING'`, `date <= monthEnd` e `account_id IN A_op` (cobre agendamentos do mês atual e eventuais contas atrasadas ainda pendentes; exclui `TRANSFER` e `ADJUSTMENT` na V1).
   - `pendingIncomeCents`: soma de `amount_cents` das transações com `user_id = $userId`, `deleted_at IS NULL`, `type = 'INCOME'`, `status = 'PENDING'`, `date <= monthEnd` e `account_id IN A_op`.
5. **Comprometimento e Saldo Livre:**
   - `totalBudgetedCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{limitCents}$
   - `unspentBudgetsCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{remainingCents}$
   - `committedTotalCents` $= \text{pendingExpensesCents} + \text{unspentBudgetsCents}$
   - `safeToSpendCents` $= \text{operationalBalanceCents} - \text{committedTotalCents}$ *(pode ser negativo — indica exatamente o déficit a cobrir com o saldo atual)*
   - `projectedSafeToSpendCents` $= \text{safeToSpendCents} + \text{pendingIncomeCents}$ *(receitas `PENDING` nunca inflacionam `safeToSpendCents`)*
6. **Propriedades de Invariância Matemática (verificadas em testes):**
   - Lançar uma despesa `EFFECTIVE` em conta $A_{\text{op}}$ dentro do limite de um orçamento reduz `operationalBalanceCents` em $X$ e `unspentBudgetsCents` em $X$ → **`safeToSpendCents` permanece exatamente inalterado**.
   - Lançar uma despesa `PENDING` em conta $A_{\text{op}}$ dentro do limite de um orçamento aumenta `pendingExpensesCents` em $X$ e reduz `unspentBudgetsCents` em $X$ → **`committedTotalCents` e `safeToSpendCents` permanecem exatamente inalterados (zero dupla contagem)**.
   - Efetivar uma despesa `PENDING → EFFECTIVE` em conta $A_{\text{op}}$ reduz `operationalBalanceCents` em $X$ e `pendingExpensesCents` em $X$ → **`safeToSpendCents` permanece exatamente inalterado**.
   - Estourar um orçamento em $Y$ acima do teto em conta $A_{\text{op}}$ reduz `safeToSpendCents` em **exatamente $Y$**.
   - Transferir $Z$ (`EFFECTIVE`) de $A_{\text{op}}$ para $A_{\text{res}}$ reduz `operationalBalanceCents` e `safeToSpendCents` em $Z$ e aumenta `reserveBalanceCents` em $Z$.
7. **Ressalva explícita e transparente sobre contas não operacionais (`CREDIT_CARD` / `include_in_total = false`):**
   - Compras `EXPENSE` em `CREDIT_CARD` consomem o orçamento da categoria (reduzindo `remainingCents` e `unspentBudgetsCents`), mas não debitam `operationalBalanceCents` nem entram em `pendingExpensesCents` enquanto a fatura não for registrada como compromisso em conta operacional. Essa escolha preserva rigorosamente a coerência aritmética da tela (`unspentBudgetsCents === SUM(topLevelEnvelopes.remainingCents)`); compensação automática por fatura ficará no futuro módulo de cartões de crédito.

### RN-08 — Resumo por Competência (`PAST` e `FUTURE`)

- **Mês Passado (`periodType = 'PAST'` → `object: 'budget.summary.past'`):**
  - `totalBudgetedCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{limitCents}$
  - `totalSpentEffectiveCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{spentEffectiveCents}$
  - `totalCommittedPendingCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{committedPendingCents}$ *(transparência caso tenham ficado pendências não efetivadas naquele mês)*
  - `totalConsumedCents` $= \text{totalSpentEffectiveCents} + \text{totalCommittedPendingCents}$
  - `totalRemainingCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{remainingCents}$
  - `totalExceededCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{exceededCents}$
  - `netVarianceCents` $= \text{totalBudgetedCents} - \text{totalConsumedCents} = \text{totalRemainingCents} - \text{totalExceededCents}$ *(positivo = economia líquida; negativo = estouro líquido)*
  - `budgetsCount`: quantidade total de orçamentos configurados no mês (pais + subcategorias).
  - `exceededBudgetsCount`: quantidade de orçamentos (pais + subcategorias) com `status = 'EXCEEDED'`, coerente com os cards vermelhos exibidos na tela.
- **Mês Futuro (`periodType = 'FUTURE'` → `object: 'budget.summary.future'`):**
  - `totalBudgetedCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{limitCents}$
  - `unspentBudgetsCents` $= \sum_{e \in E_{\text{top}}(M)} e.\text{remainingCents}$ *(já descontando despesas `PENDING` com `date` dentro de `[monthStart, monthEnd]`)*
  - `pendingExpensesCents`: soma de despesas `EXPENSE` `PENDING` (`deleted_at IS NULL`) nas contas em $A_{\text{op}}$ com `date >= monthStart AND date <= monthEnd` *(estritamente dentro daquele mês futuro, sem carregar pendências atrasadas de hoje)*.
  - `plannedOutflowCents` $= \text{pendingExpensesCents} + \text{unspentBudgetsCents}$ *(sem dupla contagem)*
  - `pendingIncomeCents`: soma de receitas `INCOME` `PENDING` (`deleted_at IS NULL`) nas contas em $A_{\text{op}}$ com `date >= monthStart AND date <= monthEnd`.
  - `plannedBalanceCents` $= \text{pendingIncomeCents} - \text{plannedOutflowCents}$ *(pode ser negativo)*.

### RN-09 — Classificação de Pacing em 4 Estados com Aritmética Exata (`BigInt`)

Avaliada em ordem estrita de precedência utilizando **aritmética inteira com `BigInt`** (eliminando integralmente erros de ponto flutuante IEEE-754 como `0.1 + 0.2 === 0.30000000000000004` e overflow de `2^53 - 1`):

Sendo $c = \text{BigInt}(\text{consumedTotalCents})$, $L = \text{BigInt}(\text{limitCents}) > 0$, $d = \text{BigInt}(\text{dayOfMonth})$, $D = \text{BigInt}(\text{daysInMonth}) > 0$:

1. **`EXCEEDED`**: $c > L$
2. **`LIMIT_REACHED`**: $c === L$ *(cravou 100% — evita falso alarme em contas fixas pagas no dia 1)*
3. **`WARNING`**:
   - **Condição W1 (Limiar $\ge 80\%$ — vale em `CURRENT`, `PAST` e `FUTURE`):**
     $$c \times 100 \ge L \times 80$$
   - **OU Condição W2 (Queima acelerada — vale SOMENTE em `CURRENT`):**
     - Piso mínimo de $30\%$: $c \times 100 \ge L \times 30$
     - **E** ritmo $\ge \text{timeElapsed} + 20\text{pp}$ ($\frac{c}{L} \ge \frac{d}{D} + \frac{20}{100}$):
       $$c \times D \times 100 \ge L \times (d \times 100 + 20 \times D)$$
4. **`ON_TRACK`**: todos os demais casos.

### RN-10 — Cópia Idempotente entre Meses (`POST /budgets/copy`)

- **WHEN** o usuário solicitar cópia de `sourceYearMonth` para `targetYearMonth`,
  **THE SYSTEM SHALL**:
  1. validar ambos os meses no formato `^[1-9][0-9]{3}-(0[1-9]|1[0-2])$`;
  2. rejeitar `sourceYearMonth === targetYearMonth` com `400` (`BUDGET_COPY_SAME_MONTH`);
  3. executar a cópia dentro de uma única transação com locks `FOR UPDATE` em ordem determinística;
  4. processar primeiro os orçamentos de **Categorias Raiz** (ordenados por `categoryId` ASC) e depois os de **Subcategorias** (ordenados por `categoryId` ASC), garantindo que pais copiados já estejam presentes ao validar suas filhas;
  5. para cada orçamento da origem, classificar:
     - categoria arquivada (`isArchived = true`) → pular com motivo `ARCHIVED_CATEGORY`;
     - categoria já possui orçamento em `targetYearMonth` → pular com motivo `ALREADY_EXISTS` (nunca sobrescreve);
     - criação violaria `sum(childrenLimits) <= parentLimit` no destino (tanto ao copiar uma Pai cujo limite da origem é menor que a soma de filhas já configuradas manualmente no destino, quanto ao copiar uma Subcategoria cuja soma ultrapassaria o limite da Pai no destino) → pular com motivo `PARENT_LIMIT_EXCEEDED` (ou `LIMIT_BELOW_SUBCATEGORIES_SUM` quando o conflito for na Pai);
     - caso contrário → criar o novo orçamento em `targetYearMonth` mantendo o mesmo `limitCents`;
  6. retornar `200 OK` com `object: 'budget.copy_result'` contendo `sourceYearMonth`, `targetYearMonth`, `copiedCount`, `skippedCount`, `skippedExistingCount`, `skippedArchivedCount`, `skippedConflictCount`, `copied[]` e `skipped[]` (cada item pulado com `categoryId`, `categoryDisplayName`, `limitCents`, `reason`, `message`).
- **IF** `sourceYearMonth` não possuir nenhum orçamento,
  **THEN** a operação retorna `200 OK` com `copiedCount = 0`, `skippedCount = 0`, `copied = []`, `skipped = []` (idempotente).

### RN-11 — Lifecycle Integrado entre `categories` e `budgets`

1. **Arquivar categoria (`POST /categories/:id/archive`):**
   - **ALLOWED** mesmo com orçamentos vinculados (passados, atual ou futuros).
   - Orçamentos existentes continuam visíveis em `GET /budgets`; `POST`/`PATCH` de orçamento nessa categoria passam a retornar `409`; `DELETE /budgets/:id` permanece permitido; `POST /budgets/copy` ignora a categoria arquivada.
2. **Delete simples de categoria (`DELETE /categories/:id`):**
   - **BLOCKED (`409`, `CATEGORY_HAS_BUDGETS`)** enquanto existir qualquer orçamento vinculado à categoria (em qualquer `yearMonth`), incluindo detalhe da quantidade de orçamentos vinculados.
   - Reforçado no PostgreSQL via `FK_budgets_category` (`ON DELETE NO ACTION` — bloqueia deleção direta da categoria com `23503`, mas preserva `DELETE FROM users` em cascata).
3. **Delete com Merge (`POST /categories/:id/delete-with-merge` — `source → target`):**
   - Executado atomicamente na mesma transação (`EntityManager`) com locks `FOR UPDATE` em ordem determinística de UUID sobre `source`, `target` e (se `target.parentId != null`) `targetParent`.
   - Se `source` possuir orçamentos:
     - **Caso C (Conflito de mesmo mês):** se existir qualquer `yearMonth` em que **ambas** (`source` e `target`) possuam orçamento → **BLOQUEAR (`409`, `CATEGORY_MERGE_BUDGET_CONFLICT`)** listando os `conflictingYearMonths` em `details` (nunca soma nem descarta silenciosamente).
     - **Caso A (`target` é Subcategoria):** para cada `yearMonth` de orçamento em `source` no qual `target.parentId` possua orçamento, validar `sum(existingChildrenOfTargetParent) + sourceBudget.limitCents <= targetParentBudget.limitCents`; se violar em qualquer mês → **BLOQUEAR (`409`, `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`)** com detalhes do mês e limites.
     - **Caso B (`target` é Raiz com subcategorias orçadas):** para cada `yearMonth` de orçamento em `source` no qual `target` já possua subcategorias orçadas, validar `sum(budgetedChildrenOfTarget) <= sourceBudget.limitCents`; se violar em qualquer mês → **BLOQUEAR (`409`, `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`)** com detalhes do mês e limites.
     - Sem conflitos → mover atomicamente todos os orçamentos de `source` para `target` (`category_id = target.id`) antes de deletar `source`.
4. **Reorganizar `parentId` (`PATCH /categories/:id`):**
   - **Promover filha para raiz (`parentId = null`):** sempre seguro para orçamentos (apenas reduz a soma das filhas da Pai antiga).
   - **Mover subcategoria para novo Pai ou rebaixar raiz para subcategoria (`parentId = newParentId`):**
     - Para cada `yearMonth` em que **tanto** a categoria movida **quanto** `newParentId` possuam orçamento, validar `sum(existingBudgetedChildrenOfNewParent) + movedCategoryBudget.limitCents <= newParentBudget.limitCents`.
     - Se violar em qualquer mês → **BLOQUEAR (`409`, `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`)** com detalhes dos meses conflitantes.

### RN-12 — Isolamento Multi-Tenant e Segurança

- Todas as rotas `/budgets*` exigem autenticação (`JwtAuthGuard`, e-mail verificado) e filtram rigorosamente por `userId` do token autenticado.
- Consultar, editar ou deletar orçamento pertencente a outro usuário retorna `404` (`BUDGET_NOT_FOUND`), sem vazar existência do recurso (anti-IDOR/BOLA).
- Criar orçamento referenciando `categoryId` de outro usuário retorna `404` (`BUDGET_CATEGORY_NOT_FOUND`).

---

## Casos de Borda (Edge Cases)

1. **Virada de mês às 21:30 de Brasília (00:30 UTC):** com `users.timezone = 'America/Sao_Paulo'`, em `2026-12-31T21:30:00-03:00` (`2027-01-01T00:30:00Z`), `referenceDate` deve ser `'2026-12-31'`, `currentYearMonth = '2026-12'`, `periodType = 'CURRENT'`, `dayOfMonth = 31`, `remainingDays = 1` e `dailyAllowanceCents = remainingCents`.
2. **Ano bissexto (`2024-02` vs. `2026-02`):** `daysInMonth` deve ser `29` em `2024-02` e `28` em `2026-02`; `monthEnd` deve ser `'2024-02-29'` e `'2026-02-28'`.
3. **Fronteira exata `0.1 + 0.2` no Pacing (dia 3 de um mês de 30 dias):** `dayOfMonth = 3`, `daysInMonth = 30`, `limitCents = 10000`, `consumedTotalCents = 3000` (exatamente 30%). Em ponto flutuante JS, `0.1 + 0.2 === 0.30000000000000004 > 0.30` falharia; com `BigInt` (`3000n * 30n * 100n = 9000000n >= 10000n * (300n + 600n) = 9000000n`), o status **DEVE** ser `WARNING`.
4. **Conta fixa cravada no dia 1 (`100%` exato):** `consumedTotalCents === limitCents` no dia 1/31 → `status = 'LIMIT_REACHED'` (NÃO `EXCEEDED`, NÃO `WARNING`), `remainingCents = 0`, `exceededCents = 0`, `dailyAllowanceCents = 0`.
5. **Subcategoria orçada com Pai NÃO orçada:** aparece no nível superior de `items[]` com `category.parent` preenchido e entra em `E_top(M)` (`totalBudgetedCents` e `unspentBudgetsCents`). Se depois o usuário criar orçamento na Pai, a subcategoria passa a aparecer aninhada em `parent.subcategories[]` e sai de `E_top(M)` (passando a ser representada pela Pai).
6. **Subcategoria orçada estourada dentro de Pai sob controle:** `Alimentação` (`limit = 500`, `consumed = 400`, `remaining = 100`, `ON_TRACK`) com `Energéticos` (`limit = 50`, `consumed = 70`, `exceeded = 20`, `EXCEEDED`). Em `CURRENT`, `unspentBudgetsCents` usa `remainingCents` da Pai (`100`), sem somar a filha; em `PAST`, `totalRemainingCents` e `totalExceededCents` usam `E_top` (`100` e `0`), mas `exceededBudgetsCount` contabiliza `1` (pois `Energéticos` estourou).
7. **Despesa em subcategoria arquivada ou sem orçamento:** entra integralmente no consumo (`spentEffectiveCents`, `committedPendingCents`, `transactionCount`) da Categoria Pai orçada.
8. **Despesa `PENDING` atrasada de mês anterior em categoria orçada no mês atual:** não consome o orçamento do mês atual (pois `date < monthStart`), mas entra em `pendingExpensesCents` (`date <= monthEnd`), reduzindo `safeToSpendCents` sem dupla contagem.
9. **Despesa `soft-deleted` (`deleted_at IS NOT NULL`):** nunca entra em consumo de orçamento, `operationalBalanceCents`, `reserveBalanceCents`, `pendingExpensesCents` ou `pendingIncomeCents`.
10. **Saldo negativo (`safeToSpendCents < 0`):** permitido e preservado sem clamp para zero, informando exatamente quanto falta cobrir.
11. **Concorrência (`POST /budgets` simultâneo em duas subcategorias da mesma Pai):** duas requisições concorrentes tentando alocar `300` + `300` sob Pai de `500` devem serializar pelo lock `FOR UPDATE` na família e apenas uma pode vencer; a outra deve receber `409` (`BUDGET_PARENT_LIMIT_EXCEEDED`).
12. **Merge Caso B (`source` com orçamento → `target` raiz sem orçamento mas com subcategorias orçadas):** se `source` tem `limit = 100` em `2026-12` e `target` (raiz) tem subcategoria com `limit = 150` em `2026-12`, o merge deve ser bloqueado com `409` tanto na aplicação quanto na trigger do PostgreSQL.
13. **`DELETE FROM users` em cascata com orçamentos existentes:** deve funcionar sem erro `23503` graças a `FK_budgets_category` usar `ON DELETE NO ACTION` (e não `RESTRICT`).
14. **Rollout N/N+1 de cache Redis `users:id:*`:** payload antigo de usuário no Redis sem o campo `timezone` deve hidratar com fallback `'America/Sao_Paulo'` sem erro.

---

## Critérios de Aceite

1. **CRUD + Hierarquia:** `POST /budgets`, `PATCH /budgets/:id` e `DELETE /budgets/:id` validam tipo (`EXPENSE`), estado (`!isArchived`, `!isSystem`), limites positivos, unicidade e `sum(childrenLimits) <= parentLimit`, retornando erros estruturados no padrão `PlatformErrors`.
2. **Consumo e Agregação na Pai:** `GET /budgets` retorna `spentEffectiveCents`, `committedPendingCents`, `consumedTotalCents`, `remainingCents`, `exceededCents`, `consumedRatio`, `dailyAllowanceCents`, `transactionCount`, `averageTicketCents`, `subcategoriesAllocatedCents`, `subcategoriesUnallocatedCents` e `subcategories[]`, somando toda a subárvore da Pai (inclusive filhas arquivadas e sem orçamento).
3. **Invariância Matemática do `Safe-to-Spend`:** todos os 6 passos da tabela de exemplos (estado inicial, gasto dentro do teto, pagamento de `PENDING`, lançamento de `PENDING` dentro do orçamento, estouro acima do teto, transferência para `INVESTMENT`) e receitas `PENDING` isoladas em `projectedSafeToSpendCents` passam com precisão exata em centavos.
4. **Competências `PAST` e `FUTURE`:** `GET /budgets` retorna `budget.summary.past` e `budget.summary.future` com todos os campos corretos, sem misturar saldo de hoje em meses passados/futuros e sem dupla contagem de `PENDING` futuros.
5. **Pacing com `BigInt`:** todos os 4 estados (`EXCEEDED`, `LIMIT_REACHED`, `WARNING`, `ON_TRACK`), incluindo a fronteira exata `0.1 + 0.2` (dia 3 de 30 com 30%) e conta fixa cravada no dia 1 (100% → `LIMIT_REACHED`), passam sem erro de arredondamento.
6. **Cópia Idempotente (`POST /budgets/copy`):** pula arquivadas, já existentes e conflitos hierárquicos, processando pais antes de filhas e retornando relatório detalhado `budget.copy_result`.
7. **Timezone por usuário:** `users.timezone` nasce com default `'America/Sao_Paulo'`, é exposto em `GET /users/me`, possui catálogo oficial no backend e respeita virada de mês no fuso do usuário.
8. **Lifecycle `categories` ↔ `budgets`:** arquivamento, bloqueio de delete simples, merge (Casos A, B e C) e movimentação de `parentId` respeitam 100% das regras em transação atômica e na trigger do PostgreSQL.
9. **Qualidade e Documentação:** `format:check`, `lint:check`, `typecheck`, `build`, suíte unitária, E2E e integração real com PostgreSQL 16 passam com exit code 0, e toda a documentação viva + Swagger em PT-BR estão completos e atualizados.
