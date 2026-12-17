---
area: categories
type: integration
status: current
endpoint: POST /categories
---

# Create Category

Cria uma categoria raiz ou subcategoria gerenciável para o usuário autenticado.

```http
POST /categories
```

## Body

### Exemplo — Categoria Raiz

```json
{
  "displayName": "Alimentação",
  "type": "EXPENSE",
  "description": "Gastos com mercado, restaurantes e delivery",
  "colorToken": "emerald",
  "iconKey": "utensils",
  "includeInReports": true,
  "sortOrder": 0
}
```

### Exemplo — Subcategoria

```json
{
  "parentId": "38d192ba-1a87-4f34-a08d-9c51ad49b4a1",
  "displayName": "Delivery"
}
```

## Campos

| Campo | Tipo | Obrigatório | Observação |
| --- | --- | :---: | --- |
| `parentId` | `string \| null` | não | UUID da categoria pai raiz e ativa. Se omitido ou `null`, cria categoria raiz. |
| `displayName` | `string` | sim | Nome exibido ao usuário. |
| `type` | `INCOME \| EXPENSE \| INVESTMENT` | condicional | Obrigatório para categoria raiz. Opcional quando `parentId` é informado (herda `parent.type`; se enviado e divergir, retorna `409 CATEGORY_PARENT_TYPE_MISMATCH`). `TRANSFER` e `ADJUSTMENT` são reservados ao backend. |
| `description` | `string \| null` | não | Descrição opcional. |
| `colorToken` | `string \| null` | não | Token oficial de cor; veja `GET /categories/metadata`. Quando omitido em subcategoria, persiste e retorna `null` (herança visual no frontend). |
| `iconKey` | `string \| null` | não | Token oficial de ícone; veja `GET /categories/metadata`. Quando omitido em subcategoria, persiste e retorna `null` (herança visual no frontend). |
| `includeInReports` | `boolean` | não | Default `true` para raiz; quando omitido em subcategoria, herda `parent.includeInReports`. |
| `sortOrder` | `number` | não | Default `0`; inteiro entre `0` e `2147483647` (máximo da coluna `integer` do PostgreSQL). Acima disso retorna `400 VALIDATION_ERROR`. |

## Resposta

Retorna `CategoryResponseDto` (`object: "category.item"`, `201 Created`).

### Exemplo De Resposta — Subcategoria

```json
{
  "object": "category.item",
  "id": "7f3c8a10-4b22-4f88-9e12-1b8a42c90011",
  "parentId": "38d192ba-1a87-4f34-a08d-9c51ad49b4a1",
  "name": "delivery",
  "displayName": "Delivery",
  "description": null,
  "type": "EXPENSE",
  "colorToken": null,
  "iconKey": null,
  "isSystem": false,
  "includeInReports": true,
  "isArchived": false,
  "archivedAt": null,
  "sortOrder": 0,
  "isEditable": true,
  "isVisibleInManagement": true,
  "createdAt": "2026-05-23T18:05:00.000Z",
  "updatedAt": "2026-05-23T18:05:00.000Z"
}
```

## Regras Para O Frontend

- Não envie `userId`.
- Não envie `name`; ele é gerado pelo backend.
- Não use este endpoint para criar `TRANSFER` ou `ADJUSTMENT`.
- Envie apenas `iconKey` e `colorToken` presentes em `GET /categories/metadata`.
- Quando `colorToken` ou `iconKey` vierem como `null` em uma subcategoria, aplique a herança visual a partir da categoria pai na interface.
- A unicidade de nome canônico ativo é avaliada no escopo do pai (`userId + type + parentId + name`): subcategorias sob pais diferentes podem ter o mesmo nome, mas irmãs sob o mesmo pai não.

## Respostas

| Status | Código / Quando |
| ---: | --- |
| `201` | Categoria ou subcategoria criada. |
| `400` | Body inválido, `type` ausente para categoria raiz ou tipo técnico enviado (`TECHNICAL_CATEGORY_CANNOT_BE_CREATED`). |
| `401` | Sessão ausente ou inválida. |
| `404` | `CATEGORY_PARENT_NOT_FOUND` — `parentId` não encontrado, de outro usuário ou sistêmico/técnico. |
| `409` | `CATEGORY_PARENT_ARCHIVED` — categoria pai arquivada. |
| `409` | `CATEGORY_PARENT_TYPE_MISMATCH` — `type` enviado diverge de `parent.type`. |
| `409` | `CATEGORY_HIERARCHY_DEPTH_EXCEEDED` — `parentId` aponta para outra subcategoria (máximo 2 níveis). |
| `409` | `CATEGORY_NAME_ALREADY_EXISTS` — já existe categoria ativa com mesmo nome canônico e tipo no escopo alvo. |
