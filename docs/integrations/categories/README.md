---
area: categories
type: integration
status: current
---

# Categories Integration

Este diretório descreve como o frontend deve consumir o módulo HTTP de categories.

Para regras de negócio e decisões arquiteturais, use [Categories architecture](../../categories/README.md) e [Subcategories decisions](../../categories/decisions/subcategories.md).

## Autenticação

Todas as rotas exigem sessão autenticada por cookies HttpOnly. Use `credentials: 'include'` no `fetch` ou `withCredentials: true` no `axios`.

O `userId` sempre vem da sessão autenticada. Clientes não devem enviar `userId` no body.

## Endpoints

- [Create category](./create-category.md)
- [Get category metadata](./get-category-metadata.md)
- [List categories](./list-categories.md)
- [Get category](./get-category.md)
- [Update category](./update-category.md)
- [Archive category](./archive-category.md)
- [Unarchive category](./unarchive-category.md)
- [Delete category](./delete-category.md)
- [Delete category with merge](./delete-category-with-merge.md)

## Modelo De Resposta

```json
{
  "object": "category.item",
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
  "updatedAt": "2026-05-23T18:00:00.000Z"
}
```

## Subcategorias Em 2 Níveis

Categorias suportam uma hierarquia fixa de **2 níveis** (**Categoria Raiz -> Subcategorias**), representada por `parentId`:

- **Categoria Raiz:** `parentId: null`. Pode possuir 0 ou N subcategorias.
- **Subcategoria:** `parentId: "<uuid>"` apontando para uma categoria raiz do mesmo usuário e do mesmo `type` (`INCOME`, `EXPENSE` ou `INVESTMENT`). Não pode possuir subcategorias filhas.
- **Formato em árvore vs. plano (discriminado por `object`):**
  - `GET /categories` retorna `object: "category.list"` com `data[]` contendo apenas categorias raiz paginadas (`object: "category.tree_item"`), cada uma com `children: CategoryResponseDto[]` (`object: "category.item"`).
  - `GET /categories/:id` retorna `CategoryTreeItemResponseDto` (`object: "category.tree_item"` com `children: CategoryResponseDto[]`) quando o registro consultado for raiz (`parentId: null`) e `CategoryResponseDto` (`object: "category.item"`, **omitindo** `children`) quando for subcategoria (`parentId != null`). Use o campo `object` para narrowing seguro.
  - `POST /categories` e `PATCH /categories/:id` retornam o formato plano `CategoryResponseDto` (`object: "category.item"`) com `parentId`.
- **Tokens visuais (`colorToken` e `iconKey`):** são persistidos e retornados crus como salvos no banco. Quando omitidos na criação ou limpos na edição de uma subcategoria, retornam `null`; a herança visual a partir da categoria pai é responsabilidade do frontend.

## Códigos De Erro Da Hierarquia

| Código | HTTP | Quando ocorre |
| --- | :---: | --- |
| `INVALID_CATEGORY` | `400` | Auto-referência (`parentId === id`) ou invariante de domínio violada. |
| `CATEGORY_PARENT_NOT_FOUND` | `404` | `parentId` não existe, pertence a outro usuário ou é categoria sistêmica/técnica. |
| `CATEGORY_PARENT_ARCHIVED` | `409` | Criar/mover subcategoria sob pai arquivado, ou desarquivar subcategoria cujo pai está arquivado. |
| `CATEGORY_PARENT_TYPE_MISMATCH` | `409` | `type` informado na criação ou `category.type` na reorganização difere de `parent.type`. |
| `CATEGORY_HIERARCHY_DEPTH_EXCEEDED` | `409` | `parentId` aponta para outra subcategoria (3º nível) ou tentativa de rebaixar raiz que possui subcategorias (ativas ou arquivadas). |
| `CATEGORY_HAS_ACTIVE_SUBCATEGORIES` | `409` | Tentativa de arquivar categoria raiz que possui ao menos uma subcategoria ativa. |
| `CATEGORY_HAS_SUBCATEGORIES` | `409` | Tentativa de `DELETE /categories/:id` ou `POST /categories/:id/delete-with-merge` em categoria raiz que possui subcategorias (ativas ou arquivadas). |
| `CATEGORY_NAME_ALREADY_EXISTS` | `409` | Nome canônico duplicado no escopo ativo `(userId, type, parentId, name)`. |

## Tipos

Tipos gerenciáveis pelo frontend:

- `INCOME`
- `EXPENSE`
- `INVESTMENT`

Tipos técnicos reservados ao backend:

- `TRANSFER`
- `ADJUSTMENT`

O frontend não deve tentar criar, editar, arquivar ou deletar categorias técnicas.

## Tokens Visuais

Categorias usam `iconKey` e `colorToken`.

Antes de montar tela de criação/edição, o frontend pode consultar [Get category metadata](./get-category-metadata.md). O backend valida os tokens recebidos e rejeita valores fora do catálogo.

O frontend continua responsável por mapear `iconKey` para componente visual e `colorToken` para classes/tema local.

## Nome

O frontend envia `displayName`.

O backend gera `name`, que é canônico e usado para unicidade e busca.

Exemplo:

```json
{
  "displayName": "Alimentação",
  "name": "alimentacao"
}
```

## Cache Do Frontend

Após mutations que retornam `204`, recarregue `GET /categories` ou remova/atualize o item no cache local.

Após `POST /categories` e `PATCH /categories/:id`, o response já contém a categoria atualizada.
