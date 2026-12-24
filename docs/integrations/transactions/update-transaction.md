---
area: transactions
type: integration
status: current
method: PATCH
path: /transactions/:id
---

# Update Transaction

Atualiza dados editáveis de uma transaction.

Esta rota não muda `status`. Para efetivar uma pendência, use [Confirm transaction](./confirm-transaction.md).

## Body

Todos os campos são opcionais, mas pelo menos um deve ser enviado.

```json
{
  "amountCents": 2500,
  "date": "2026-06-24",
  "description": "Valor corrigido"
}
```

Também podem ser enviados:

- `accountId`;
- `destinationAccountId`;
- `categoryId`, somente para `INCOME`/`EXPENSE`;
- `direction`, somente para `ADJUSTMENT`.

O `type` é imutável depois da criação: enviar `type` nesta rota retorna `400 VALIDATION_ERROR`. Para corrigir o tipo de um lançamento, exclua-o e crie outro com o tipo certo. Uma `TRANSFER` não pode ser excluída; corrija-a com uma transferência reversa.

Em `TRANSFER` e `ADJUSTMENT` não envie `categoryId`: o backend mantém a category técnica.

## Response

`200 OK`

Retorna o modelo atualizado.

## Erros Esperados

- `VALIDATION_ERROR` (inclui o envio de `type`)
- `TRANSACTION_NOT_FOUND`
- `TRANSACTION_UPDATE_EMPTY`
- `INVALID_TRANSACTION`
- `TRANSACTION_ACCOUNT_UNAVAILABLE`
- `TRANSACTION_CATEGORY_UNAVAILABLE`
- `TRANSACTION_CATEGORY_INCOMPATIBLE`
- `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` (`422`)
