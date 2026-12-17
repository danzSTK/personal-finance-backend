---
area: transactions
feature: amount-limits
type: spec-design
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/188
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/module-boundaries.md
---

# Design - Limites De Valor E Volume Por Conta

## 1. Constantes

| Constante | Valor | Arquivo |
|---|---|---|
| `TRANSACTION_AMOUNT_CENTS_MAX` | `100_000_000_000` | `common/models/constants/transaction.constants.ts` |
| `ACCOUNT_INITIAL_BALANCE_CENTS_MAX` | `100_000_000_000` | `common/models/constants/account.constants.ts` |
| `ACCOUNT_VOLUME_CENTS_MAX` | `Number.MAX_SAFE_INTEGER` | `common/models/constants/transaction.constants.ts` |

`TRANSACTION_AMOUNT_CENTS_MAX` continua sendo a única fonte para DTOs de
`transactions` e `fiscal-notes`, para `Transaction.validateAmount` e para o teto do
delta do reajuste de saldo. `TRANSACTION_TARGET_BALANCE_CENTS_MIN/MAX` permanecem: o
delta já é limitado pelo teto por lançamento.

## 2. Volume Por Conta

Volume de uma conta $a$:

$$V(a) = \text{initial}(a) + \sum_{t \in T(a)} \text{amount}(t)$$

com $T(a)$ = lançamentos do usuário com `deleted_at IS NULL` e `account_id = a`, mais as
`TRANSFER` com `destination_account_id = a` (as mesmas pernas e predicados de
`AccountBalanceRepository`). Todos os status e tipos entram, então
$|\text{saldo atual}| \le V$, $|\text{saldo projetado}| \le V$ e toda soma por período
$\le V$. Como `initial >= 0` (domínio e `CHK_accounts_initial_balance_cents`),
$V$ limita o valor absoluto de qualquer agregado por conta.

### Porta De Leitura

`IAccountBalanceRepository.getVolumes({ userId, accountIds, excludeTransactionId? })`
executa um `SELECT` com soma em `numeric` (sem overflow de `bigint` nem float) e devolve
`bigint`. `AccountBalanceQueryPort.getAccountVolumes` expõe a leitura a `transactions`
(mesma porta que o reajuste já usa para o saldo; sem dependência nova entre módulos).

### Serviço De Aplicação

`AccountVolumeLimitService.assertWithinLimit({ userId, next, previous? }, options)`
(`transactions/application/services`):

1. Contas participantes de `next`: `accountId` e, em `TRANSFER`, `destinationAccountId`.
2. Na criação, verifica todas. Na edição/confirmação (`previous` = snapshot antes do
   `applyPatch`), verifica só contas **novas** ou com `amountCents` **maior** que o
   persistido, para não bloquear edições neutras ou redutoras em contas legadas.
3. Lê `V` excluindo o próprio lançamento (`excludeTransactionId`) e rejeita se
   `V + BigInt(next.amountCents) > BigInt(ACCOUNT_VOLUME_CENTS_MAX)` com
   `AccountAmountLimitExceededError`.

### Concorrência

Todos os fluxos já travam as contas (`AccountBalanceLockPort`, `FOR UPDATE` em ordem
determinística) antes de ler/gravar. A verificação roda depois do lock e na mesma
transação, então duas escritas concorrentes na mesma conta se serializam e a segunda
enxerga o volume da primeira. A importação de NFC-e delega a `CreateTransactionUseCase`
com o `manager` da importação; a rejeição reverte a importação inteira.

### Pontos De Chamada

| Use case | Quando |
|---|---|
| `CreateTransactionUseCase` | após `TransactionFactory.create`, antes de `save` (cobre transferência e NFC-e) |
| `UpdateTransactionUseCase` | após `applyPatch`, antes de `save`, com `previous` |
| `ConfirmTransactionUseCase` | após `confirm(patch)`, antes de `save`, com `previous` (sem patch = nenhuma consulta) |
| `CreateBalanceAdjustmentUseCase` | após calcular o delta, antes de `save` |

Não existe fluxo de restauração (`undelete`) nem edição de `initialBalanceCents` hoje; se
algum for criado, deve chamar o mesmo serviço (restauração) ou revalidar o teto de saldo
inicial e o volume (edição).

## 3. Saldo Inicial

`Account.create` valida `0 <= initialBalanceCents <= ACCOUNT_INITIAL_BALANCE_CENTS_MAX`
(`INVALID_ACCOUNT`). `Account.reconstitute` não valida: contas legadas continuam
carregáveis. `CreateAccountDto` usa `@Max(ACCOUNT_INITIAL_BALANCE_CENTS_MAX)`.

## 4. Estouro Residual De Agregados

- `AggregateAmountOutOfRangeError` (`shared/application/errors`), `ApplicationError`
  com `code = AGGREGATE_AMOUNT_OUT_OF_RANGE`, `details: null`.
- Um único `toSafeCents` compartilhado em `common/utils/safe-cents.util.ts` substitui as
  três cópias (`AccountBalanceRepository`, `TransactionRepository` e `budgets`). Inteiro
  válido fora da faixa segura (comparado em `BigInt`) lança o erro tipado; string vazia,
  não inteira, `null`/`undefined` ou tipo errado continuam `Error` genérico (dado
  corrompido, `500`).
- `AppExceptionFilter`: ambos os `code` mapeados para `422` em `ERROR_STATUS_BY_CODE`;
  como não é `500`, não há log de erro nem alerta `CRITICAL`.

## 5. Impacto Em Dados Existentes

Sem migration (ver DEC-002). Lançamentos legados com `amount_cents > 1e11` continuam
legíveis, somáveis, removíveis e editáveis nos demais campos: `Transaction.applyPatch` e
`confirm` só revalidam `amountCents` contra o teto quando o patch define um valor diferente
do persistido (ver DEC-010). Contas legadas acima do volume seguro
continuam respondendo `422 AGGREGATE_AMOUNT_OUT_OF_RANGE` nas leituras agregadas até o
usuário reduzir/remover lançamentos.

### Custo Da Leitura De Volume

`getVolumes` lê todas as transações ativas da account (origem e perna de destino de
`TRANSFER`) dentro do lock; os índices parciais `*_effective` não servem, então a consulta
usa os índices de `user_id`. Custo aceito no V0 sem migration, com gatilho e índices
candidatos em DEC-011.

### DTO De Edição E Valor Legado

`UpdateTransactionDto` e `CreateTransactionDto` mantêm `@Max(TRANSACTION_AMOUNT_CENTS_MAX)`
em `amountCents`. Um `PATCH` HTTP que reenvia o valor legado acima do teto recebe
`400 VALIDATION_ERROR`; só edições parciais **sem** `amountCents` funcionam para essas
linhas (o frontend deve omitir o valor inalterado). O domínio já tolera o valor inalterado
(DEC-010); o DTO é a barreira para quem reenvia o campo.

### Orçamentos

`GET /budgets` usa `safe-cents-arithmetic` (BigInt). Overflow dessa aritmética lança
`BudgetAmountOutOfRangeError` no domínio e o use case do overview o traduz para
`AggregateAmountOutOfRangeError` (`422`, DEC-012); não vira `400 INVALID_BUDGET`.

## 6. Testes

- Domínio: fronteira do teto do lançamento e do saldo inicial; conta legada acima do
  teto ainda renomeável.
- Serviço e use cases (portas mockadas): rejeição acima de `MAX_SAFE`, nenhum `save`,
  confirmação sem patch sem consulta, edições neutras/redutoras sem consulta.
- Filtro: ambos os `code` em `422`, sem alerta.
- `toSafeCents`: estouro tipado versus dado inválido genérico.
- Integração (`transactions-account-amount-limits-postgres.integration-spec.ts`,
  Testcontainers): volume real (predicados e pernas), criação exatamente em
  `MAX_SAFE`, +1 rejeitado sem persistir, transferência, concorrência, edição,
  confirmação, reajuste e leituras agregadas com erro tipado.
