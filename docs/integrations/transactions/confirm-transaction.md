---
area: transactions
type: integration
status: current
method: PATCH
path: /transactions/:id/confirm
---

# Confirm Transaction

Confirma uma transaction `PENDING` como `EFFECTIVE`.

O body pode ser vazio ou conter ajustes finais antes da confirmação.

O body aceita os mesmos campos editáveis de [Update transaction](./update-transaction.md), exceto `type`: o tipo é imutável e enviá-lo retorna `400 VALIDATION_ERROR`.

Em `TRANSFER` e `ADJUSTMENT` não envie `categoryId`: o backend mantém a category técnica.

## Request

```http
PATCH /transactions/:id/confirm
Content-Type: application/json
```

```json
{
  "amountCents": 2500,
  "date": "2026-06-24"
}
```

## Response

`200 OK`

Retorna a transaction com:

- `status = EFFECTIVE`;
- `effectiveAt` preenchido.

## Erros Esperados

- `VALIDATION_ERROR` (inclui o envio de `type`)
- `TRANSACTION_NOT_FOUND`
- `TRANSACTION_ALREADY_EFFECTIVE`
- `INVALID_TRANSACTION`
- `TRANSACTION_ACCOUNT_UNAVAILABLE`
- `TRANSACTION_CATEGORY_UNAVAILABLE`
- `TRANSACTION_CATEGORY_INCOMPATIBLE`
- `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` (`422`)
