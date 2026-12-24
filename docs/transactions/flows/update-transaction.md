---
area: transactions
type: flow
status: current
endpoint: PATCH /transactions/:id
related:
  - ../concepts/transaction.md
  - ../reference/invariants.md
---

# Update Transaction

Atualiza uma transaction existente do usuário autenticado.

## Entrada

PATCH aceita campos parciais:

- `accountId`;
- `destinationAccountId`;
- `categoryId`, somente para `INCOME` ou `EXPENSE`;
- `amountCents`;
- `date`;
- `description`;
- `direction`.

Status e `type` não são alterados por esta rota. O `type` é imutável depois da criação: enviá-lo retorna `400 VALIDATION_ERROR`. Veja [Transaction type](../concepts/transaction-type.md).

## Fluxo

1. Controller valida e converte entrada.
2. Use case busca a transaction não deletada do usuário.
3. Use case rejeita patch vazio.
4. Use case calcula as próximas accounts da transaction, mantendo o `type` armazenado.
5. Use case valida account/category conforme o `type` da transaction, resolvendo category técnica para `TRANSFER`/`ADJUSTMENT`.
6. Entidade aplica o patch e protege invariantes.
7. Serviço de volume garante `initial + soma dos lançamentos <= Number.MAX_SAFE_INTEGER` nas accounts cujo volume aumenta (conta nova ou valor maior que o persistido), na mesma transação e depois do lock.
8. Repository salva e retorna a transaction atualizada.

## Regras

- `destinationAccountId` só vale para `TRANSFER` e `direction` só vale para `ADJUSTMENT`; nos outros types o valor enviado é ignorado.
- Em `TRANSFER`, a edição precisa manter um destino válido e diferente da origem.
- Em `ADJUSTMENT`, a edição precisa manter `direction` e `description`.
- Em `TRANSFER` e `ADJUSTMENT`, a category continua sendo a técnica correspondente.
- `amountCents <= 100_000_000_000`; edições que não aumentam o volume de nenhuma account (descrição, redução de valor) nunca falham por `ACCOUNT_AMOUNT_LIMIT_EXCEEDED`.

## Erros

Principais codes:

- `TRANSACTION_NOT_FOUND`;
- `TRANSACTION_UPDATE_EMPTY`;
- `INVALID_TRANSACTION`;
- `TRANSACTION_ACCOUNT_UNAVAILABLE`;
- `TRANSACTION_CATEGORY_UNAVAILABLE`;
- `TRANSACTION_CATEGORY_INCOMPATIBLE`;
- `ACCOUNT_AMOUNT_LIMIT_EXCEEDED`.
