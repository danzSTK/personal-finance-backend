---
area: transactions
feature: amount-limits
type: spec-decisions
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/188
related:
  - ./requirements.md
  - ./design.md
---

# Decisions - Limites De Valor E Volume Por Conta

## DEC-001 - Teto Por Lançamento De R$ 1 Bilhão

Status: accepted

`TRANSACTION_AMOUNT_CENTS_MAX = 100_000_000_000`. É um limite de negócio realista e
bem abaixo de `Number.MAX_SAFE_INTEGER`. A constante é a fonte única para DTOs,
domínio, delta do reajuste e filtros de `fiscal-notes`.

## DEC-002 - Teto De Negócio Só No Domínio E No DTO (Sem `CHECK`)

Status: accepted

O teto pode mudar por decisão de produto; um `CHECK` de banco exigiria migration a
cada revisão e travaria `ALTER TABLE` em `transactions`. O `CHECK` existente
(`amount_cents > 0`) e a invariante de volume aplicada no write protegem a faixa
segura. Não há migration nesta entrega (revisado com `database-review`).

## DEC-003 - Invariante De Volume No Write, Não Só Nas Leituras

Status: accepted

Rejeitar no momento da escrita (dentro do lock da conta) impede o estado inválido em
vez de torná-lo só "não consultável". Limitar por conta (`initial + SUM(amount)`)
é suficiente para limitar todo agregado por conta; usa `numeric`/`BigInt`, nunca float.

## DEC-004 - Confirmar Com Patch Também É Verificado

Status: accepted

Confirmar sem patch não altera o volume e não consulta. O `patch` opcional pode alterar
valor, conta e tipo; sem verificar, seria um contorno da invariante. Por isso o fluxo
confirma o volume apenas quando o patch aumenta o volume de alguma conta.

## DEC-005 - Edições Neutras Ou Redutoras Não São Bloqueadas

Status: accepted

Só contas novas ou com valor maior que o persistido são verificadas. Assim o usuário
recupera uma conta legada acima do limite editando descrição, reduzindo valores ou
removendo lançamentos.

## DEC-006 - Código `422` Para Os Dois Erros

Status: accepted

`ACCOUNT_AMOUNT_LIMIT_EXCEEDED` e `AGGREGATE_AMOUNT_OUT_OF_RANGE` respondem `422`: a
requisição é válida, mas o estado resultante não é representável. `details: null` evita
expor volumes.

## DEC-007 - Um Único `toSafeCents` Compartilhado

Status: accepted

Substitui as três cópias para que a distinção "estouro de faixa" (`422` tipado) versus
"dado inválido" (`500`) seja idêntica em accounts, transactions e budgets. Fica em
`common/utils` e depende apenas do erro compartilhado de `shared/application`, sem
violar `module-boundaries.md`.

## DEC-008 - Saldo Inicial Não É Editável Hoje

Status: accepted

Não existe fluxo de edição de `initialBalanceCents`. O teto é validado em
`Account.create` e no DTO; `reconstitute` não valida. Um futuro fluxo de edição deve
validar o teto quando o valor mudar e a invariante de volume.

## DEC-009 - Fora De Escopo

Status: accepted

Política de saldo negativo (issue #51), `CHECK` de teto no banco e frontend.

## DEC-010 - Valor Só É Revalidado Quando Muda

Status: accepted

`Transaction.applyPatch` (e `confirm` com patch) valida `amountCents` contra o teto apenas
quando o patch define um valor diferente do persistido. Assim um lançamento legado com
`amount_cents > 1e11` aceita edição de descrição, data e demais campos sem que o usuário
precise antes reduzir o valor. Definir um valor novo acima do teto continua sendo rejeitado
(`INVALID_TRANSACTION`). `Transaction.create` sempre valida.

## DEC-011 - Custo Da Leitura De Volume Aceito No V0

Status: accepted

`getVolumes` soma `amount_cents` por `account_id` e por `destination_account_id` com
`deleted_at IS NULL`, dentro do lock da account. Os índices parciais `*_effective` não
atendem esse predicado (ele cobre todos os status), então a consulta percorre as
transações ativas do usuário pelos índices de `user_id`. Com os volumes de V0 o custo é
aceito e não há migration nesta entrega.

Gatilho de revisão: p95 de criação de transação ou histórico de um usuário crescendo
além do V0. Ação: `CREATE INDEX CONCURRENTLY` em `(account_id) INCLUDE (amount_cents)
WHERE deleted_at IS NULL` e o equivalente para a perna de destino
(`(destination_account_id) INCLUDE (amount_cents) WHERE deleted_at IS NULL AND type = 'TRANSFER'`),
via skill `migration-rollout`. Ainda não existe precedente de migration `CONCURRENTLY` no
repositório, então o primeiro caso exige definir o padrão (transação desabilitada na migration).

## DEC-012 - Estouro De Aritmética De Orçamentos Vira `AGGREGATE_AMOUNT_OUT_OF_RANGE`

Status: accepted

`safe-cents-arithmetic` (domínio de `budgets`) lança `BudgetAmountOutOfRangeError`
(`DomainError` interno, sem dependência de `ApplicationError`) quando o resultado sai do
inteiro seguro. `GetBudgetsOverviewUseCase` traduz esse erro para
`AggregateAmountOutOfRangeError` (`422`). Operando não inteiro/inseguro continua
`InvalidBudgetError` (`400 INVALID_BUDGET`), assim como toda validação de limite em
criar/editar orçamento.

