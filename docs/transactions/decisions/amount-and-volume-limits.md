---
area: transactions
type: decision
status: current
related:
  - ../concepts/transaction-amount.md
  - ../reference/invariants.md
  - ../../accounts/reference/invariants.md
  - ../../specs/transactions/amount-limits/specs/decisions.md
  - ../../integrations/errors.md
---

# Amount And Volume Limits

## Decisão

- Cada transaction tem `amountCents <= 100_000_000_000` (R$ 1 bilhão), constante `TRANSACTION_AMOUNT_CENTS_MAX`.
- `initialBalanceCents` de uma account novo tem o mesmo teto (`ACCOUNT_INITIAL_BALANCE_CENTS_MAX`).
- O **volume** de cada account nunca ultrapassa `Number.MAX_SAFE_INTEGER`:

```text
initial_balance_cents + SUM(amount_cents) <= 9007199254740991
```

A soma cobre todas as transactions não deletadas da account, de qualquer status e type, incluindo a origem e o destino de `TRANSFER`.

## Por Que

Saldo, projeção e somas por período são agregados de muitas transactions. Limitar o volume por account garante que todo agregado por account cabe em inteiro seguro. Antes, um único lançamento de `Number.MAX_SAFE_INTEGER` deixava `GET /accounts`, `/accounts/summary`, `GET /transactions` (resumo) e `GET /budgets` com `500`.

## Como É Aplicada

- A checagem roda na mesma transação do banco, depois do lock das accounts e antes de persistir, em criar, editar, confirmar com patch, transferir (as duas accounts), reajustar saldo e importar NFC-e.
- Confirmar sem patch não altera o volume e não é checado.
- Violação responde `422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED` (`details: null`) e não persiste nada.
- Edições que não aumentam o volume de nenhuma account (descrição, redução de valor) nunca são bloqueadas, para permitir recuperar dados legados.
- Somas entre accounts (resumo de accounts, resumo da listagem, orçamentos) podem exceder a faixa mesmo com o volume por account limitado; nesse caso respondem `422 AGGREGATE_AMOUNT_OUT_OF_RANGE`, nunca `500`.

## O Que Não Muda

- O banco só garante `amount_cents > 0`; os tetos são regras de negócio no domínio e nos DTOs e podem mudar sem migration.
- Política de saldo negativo continua em aberto ([open questions](../reference/open-questions.md)).

Spec completa: [amount-limits](../../specs/transactions/amount-limits/specs/design.md).
