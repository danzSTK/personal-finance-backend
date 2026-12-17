---
area: categories
type: integration
status: current
endpoint: GET /categories
---

# List Categories

Lista categorias gerenciáveis do usuário autenticado em **formato de árvore** (categorias raiz paginadas com suas subcategorias em `children[]`).

```http
GET /categories
```

Categorias sistêmicas e técnicas não aparecem nesta rota.

## Query Params

| Campo | Tipo | Default | Observação |
| --- | --- | --- | --- |
| `page` | `number` | `1` | Inteiro entre `1` e `10000`; acima disso retorna `400 VALIDATION_ERROR` (paginação sobre **categorias raiz**). |
| `limit` | `number` | `20` | Entre `1` e `100` (quantidade máxima de **categorias raiz** por página). |
| `type` | `INCOME \| EXPENSE \| INVESTMENT` | - | Filtra por tipo gerenciável. |
| `search` | `string` | - | Busca case-insensitive por `displayName` e por `name` canônico (sem acento). |
| `includeArchived` | `boolean` | `false` | Quando `true`, inclui raízes e subcategorias arquivadas. |

Exemplo:

```http
GET /categories?page=1&limit=20&type=EXPENSE&search=alimentacao
```

## Regras Da Árvore E Paginação

- **`data[]` e paginação por raízes:** retorna `ListCategoriesResponseDto` (`object: "category.list"`). `data[]` contém apenas categorias raiz (`object: "category.tree_item"`, `parentId: null`), cada uma trazendo `children: CategoryResponseDto[]` (`object: "category.item"`). `meta.total`, `meta.totalPages`, `hasNextPage` e `hasPreviousPage` são calculados exclusivamente sobre as **categorias raiz**, garantindo que um pai nunca seja separado de suas subcategorias entre páginas.
- **Ordenação:** tanto as raízes quanto `children[]` dentro de cada raiz são ordenadas por `sortOrder ASC, displayName ASC, createdAt ASC, id ASC`.
- **Comportamento de `includeArchived`:**
  - `false` (padrão): retorna apenas raízes ativas contendo apenas subcategorias ativas.
  - `true`: retorna raízes ativas e arquivadas, cada uma contendo suas subcategorias ativas e arquivadas.
- **Comportamento de `search`:**
  - Se `search` corresponder à categoria raiz (`displayName` ou `name` canônico), a raiz é retornada com **todas** as suas subcategorias visíveis (respeitando `includeArchived`).
  - Se `search` não corresponder à raiz, mas corresponder a uma ou mais de suas subcategorias visíveis, a raiz correspondente é retornada contendo **apenas** as subcategorias que satisfizeram `search`.
- Quando o usuário não possui subcategorias, cada raiz é retornada com `parentId: null` e `children: []`.

## Resposta

```json
{
  "object": "category.list",
  "data": [
    {
      "object": "category.tree_item",
      "id": "38d192ba-1a87-4f34-a08d-9c51ad49b4a1",
      "parentId": null,
      "name": "alimentacao",
      "displayName": "Alimentação",
      "description": null,
      "type": "EXPENSE",
      "colorToken": "emerald",
      "iconKey": "utensils",
      "isSystem": false,
      "includeInReports": true,
      "isArchived": false,
      "archivedAt": null,
      "sortOrder": 0,
      "isEditable": true,
      "isVisibleInManagement": true,
      "createdAt": "2026-05-23T18:00:00.000Z",
      "updatedAt": "2026-05-23T18:00:00.000Z",
      "children": [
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
      ]
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "limit": 20,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

## Respostas

| Status | Quando |
| ---: | --- |
| `200` | Lista em árvore carregada. |
| `400` | Query params inválidos (`CATEGORY_INVALID_LIST_QUERY` ou erro de validação). |
| `401` | Sessão ausente ou inválida. |
