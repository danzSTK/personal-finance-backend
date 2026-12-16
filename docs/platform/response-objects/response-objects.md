---
area: platform
type: contract
status: current
related:
  - ../integrations/response-objects.md
---

# Response Objects

Response objects declaram o shape do payload retornado usando a propriedade `object`.

Essa regra existe para evitar ambiguidade em consumers, especialmente quando um endpoint pode retornar mais de um shape.

## Regra

Todo response DTO novo deve declarar:

```json
{
  "object": "module.shape"
}
```

O valor de `object` deve vir do catálogo centralizado:

```text
api/src/common/models/constants/response-object.constants.ts
```

## Naming

Use identifiers estáveis separados por módulo/shape:

- `transaction.list`
- `transaction_summary.type`
- `transaction_summary.overview`
- `account.list`
- `category.item` (`RESPONSE_OBJECT_TYPES.CATEGORY_ITEM`) — `CategoryResponseDto` (`POST /categories`, `PATCH /categories/:id`, subcategorias em `GET /categories/:id` e itens em `children[]`)
- `category.tree_item` (`RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM`) — `CategoryTreeItemResponseDto` (itens raiz em `GET /categories` e categoria raiz em `GET /categories/:id`)
- `category.list` (`RESPONSE_OBJECT_TYPES.CATEGORY_LIST`) — `ListCategoriesResponseDto` (`GET /categories`)
- `fiscal_note.list` (`RESPONSE_OBJECT_TYPES.FISCAL_NOTE_LIST`) — `ListFiscalNotesResponseDto` (`GET /api/v1/fiscal-notes`)
- `fiscal_note.summary` (`RESPONSE_OBJECT_TYPES.FISCAL_NOTE_SUMMARY`) — `FiscalNoteSummaryResponseDto` (itens de `GET /api/v1/fiscal-notes`)
- `fiscal_note.summary_totals` (`RESPONSE_OBJECT_TYPES.FISCAL_NOTE_SUMMARY_TOTALS`) — `ListFiscalNotesSummaryDto` (campo `summary` de `GET /api/v1/fiscal-notes`)
- `fiscal_note.preview` (`RESPONSE_OBJECT_TYPES.FISCAL_NOTE_PREVIEW`)
- `fiscal_note.import` (`RESPONSE_OBJECT_TYPES.FISCAL_NOTE_IMPORT`)
- `fiscal_note.item` (`RESPONSE_OBJECT_TYPES.FISCAL_NOTE_ITEM`)
- `user.changelog_seen` (`RESPONSE_OBJECT_TYPES.USER_CHANGELOG_SEEN`) — `MarkChangelogSeenResponseDto` (`POST /users/me/changelog-seen`)
- `health.readiness` (`RESPONSE_OBJECT_TYPES.HEALTH_READINESS`) — `ReadinessResponseDto` (`GET /health/readiness`)

O identifier descreve o shape, não uma classe TypeScript interna.

## Dynamic Responses

Quando um endpoint puder retornar shapes diferentes, cada shape deve ter DTO próprio e `object` próprio.

Exemplo:

- summary simples de transactions: `transaction_summary.type`;
- summary agrupado de transactions: `transaction_summary.overview`.

Consumers podem usar `object` para fazer narrowing seguro antes de acessar propriedades específicas.
