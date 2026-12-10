---
area: categories
type: integration
status: current
endpoint: GET /categories/:id
---

# Get Category

Busca uma categoria gerenciável específica por `id`.

```http
GET /categories/:id
```

## Query Params

| Campo | Tipo | Default | Observação |
| --- | --- | --- | --- |
| `includeArchived` | `boolean` | contextual | Opcional. Aplicável a categorias raiz para controlar a inclusão de subcategorias arquivadas em `children[]`. |

## Regras

- retorna apenas categoria do usuário autenticado;
- retorna `404` (`CATEGORY_NOT_FOUND`) para categoria inexistente, sistêmica, técnica ou de outro usuário;
- **Categoria Raiz (`parentId: null`):** retorna `CategoryTreeItemResponseDto` (`object: "category.tree_item"`) com `children: CategoryResponseDto[]` (`object: "category.item"`) ordenadas por `sortOrder ASC, displayName ASC, createdAt ASC, id ASC`:
  - quando `includeArchived=true`: inclui filhas ativas e arquivadas;
  - quando `includeArchived=false`: inclui apenas filhas ativas;
  - quando `includeArchived` é omitido: se a raiz estiver ativa, retorna apenas filhas ativas; se a raiz estiver arquivada, retorna suas filhas arquivadas;
- **Subcategoria (`parentId: "<uuid>"`):** retorna `CategoryResponseDto` (`object: "category.item"`) com `parentId` preenchido e **omite** o campo `children`.

## Resposta

Retorna `GetCategoryResponseDto` (`CategoryTreeItemResponseDto | CategoryResponseDto`), discriminado pela propriedade `object`.

### Exemplo — Categoria Raiz (`object: "category.tree_item"`)

```json
{
  "object": "category.tree_item",
  "id": "38d192ba-1a87-4f34-a08d-9c51ad49b4a1",
  "parentId": null,
  "name": "alimentacao",
  "displayName": "Alimentação",
  "description": "Gastos com mercado, restaurantes e delivery",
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
```

### Exemplo — Subcategoria (`object: "category.item"`)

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

## Respostas

| Status | Quando |
|---:|---|
| `200` | Categoria encontrada |
| `400` | Query params inválidos (`VALIDATION_ERROR`) ou `:id` que não é UUID (`BAD_REQUEST`) |
| `401` | Sessão ausente ou inválida |
| `404` | `CATEGORY_NOT_FOUND` — categoria inexistente, técnica, sistêmica ou de outro usuário |
