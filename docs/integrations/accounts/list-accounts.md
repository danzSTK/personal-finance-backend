---
area: accounts
type: integration
status: current
endpoint: GET /accounts
---

# List Accounts

Lista accounts do usuário autenticado.

```http
GET /accounts
```

Por padrão, accounts arquivadas não aparecem.

## Query params

| Campo | Tipo | Default | Observação |
|---|---|---|---|
| `includeArchived` | `boolean` | `false` | Quando `true`, inclui accounts arquivadas |
| `projectedUntil` | `YYYY-MM-DD` | - | Quando enviado, retorna `balance.projectedCents` até esta data |

## Exemplo

```http
GET /accounts?includeArchived=true&projectedUntil=2026-06-30
```

## Resposta

```json
[
  {
    "object": "account.item",
    "id": "5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
    "name": "Carteira",
    "type": "CASH",
    "initialBalanceCents": 0,
    "templateId": "a9f5e96d-b623-42a4-8c5f-f4cb96d90526",
    "template": {
      "object": "account_template.item",
      "id": "a9f5e96d-b623-42a4-8c5f-f4cb96d90526",
      "type": "CUSTOM",
      "name": "Carteira",
      "colorToken": null,
      "iconKey": null,
      "logoUrl": null,
      "bankCode": null,
      "ispb": null
    },
    "includeInTotal": true,
    "isArchived": false,
    "isDefault": true,
    "balance": {
      "currentCents": 125000,
      "projectedCents": 98000,
      "projectedUntil": "2026-06-30"
    },
    "createdAt": "2026-05-02T20:00:00.000Z",
    "updatedAt": "2026-05-02T20:00:00.000Z"
  }
]
```

## Balance

`balance.currentCents` é o saldo atual da account em centavos.

`balance.projectedCents` só aparece quando `projectedUntil` é enviado. Ele é uma projeção até a data informada, considerando pendências com `date <= projectedUntil`.

O frontend decide se a leitura será exibida como saldo histórico, saldo previsto ou projeção conforme a data enviada.

## Ordenação

A listagem retorna a default primeiro e, depois, as accounts por data de criação crescente.

## Estados Importantes Para UI

- `isArchived=false`: account ativa.
- `isArchived=true`: account arquivada; só aparece quando `includeArchived=true`.
- `isDefault=true`: account padrão do usuário.
- `includeInTotal=false`: account não entra nos totais agregados do usuário.

Para usuário recém-criado, a lista pode ficar vazia por alguns instantes até a `CASH` default ser provisionada pela outbox.

A partir da `v0.3.0`, toda account retornada possui `templateId` (não nulo) e `template`; os campos legados `color` e `icon` foram removidos do response.

## Respostas

| Status | Quando |
|---:|---|
| `200` | Lista retornada |
| `401` | Sessão ausente ou inválida |
| `422` | `AGGREGATE_AMOUNT_OUT_OF_RANGE`: saldo de uma account fora da faixa de inteiro seguro (dados legados) |
