---
area: categories
type: integration
status: current
endpoint: PATCH /categories/:id
---

# Update Category

Atualiza campos editáveis e/ou reorganiza a hierarquia (`parentId`) de uma categoria ativa e gerenciável.

```http
PATCH /categories/:id
```

## Body

Todos os campos são opcionais, mas pelo menos um precisa ser enviado (enviar `{ "parentId": null }` isolado é válido para promover uma subcategoria a raiz).

```json
{
  "parentId": "38d192ba-1a87-4f34-a08d-9c51ad49b4a1",
  "displayName": "Mercado",
  "description": "Supermercado e feira",
  "colorToken": "green",
  "iconKey": "shopping-cart",
  "includeInReports": true,
  "sortOrder": 1
}
```

## Campos

| Campo | Tipo | Observação |
| --- | --- | --- |
| `parentId` | `string \| null` | Omitido mantém o pai atual; `null` promove subcategoria para raiz; UUID move subcategoria para outra raiz ou rebaixa raiz sem filhas. |
| `displayName` | `string` | Recalcula o `name` canônico. |
| `description` | `string \| null` | Pode limpar descrição com `null`. |
| `colorToken` | `string \| null` | Pode limpar cor com `null`; valores válidos vêm de `GET /categories/metadata`. |
| `iconKey` | `string \| null` | Pode limpar ícone com `null`; valores válidos vêm de `GET /categories/metadata`. |
| `includeInReports` | `boolean` | Não aceita `null`. |
| `sortOrder` | `number` | Inteiro não negativo; não aceita `null`. |

## Regras

- não permite atualizar categoria arquivada, sistêmica ou técnica (`409 CATEGORY_NOT_MANAGEABLE`);
- não permite body sem campos (`409 CATEGORY_UPDATE_EMPTY`);
- não permite mudar o `type`;
- **Reorganização via `parentId`:**
  - preserva o mesmo `id` e todas as transações vinculadas;
  - `parentId === id` retorna `400 INVALID_CATEGORY`;
  - novo pai inexistente, de outro usuário, sistêmico ou técnico retorna `404 CATEGORY_PARENT_NOT_FOUND`;
  - novo pai arquivado retorna `409 CATEGORY_PARENT_ARCHIVED`;
  - novo pai com `type` diferente retorna `409 CATEGORY_PARENT_TYPE_MISMATCH`;
  - novo pai que já seja subcategoria retorna `409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED`;
  - tentar rebaixar uma categoria raiz que possua qualquer subcategoria (ativa ou arquivada) retorna `409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED`;
- se `displayName` ou `parentId` resultar em `name` duplicado no escopo ativo `(userId, type, parentId, name)`, retorna `409 CATEGORY_NAME_ALREADY_EXISTS`.

## Resposta

Retorna `CategoryResponseDto` (formato plano com `parentId`, sem `children`).

## Respostas

| Status | Código / Quando |
| ---: | --- |
| `200` | Categoria atualizada. |
| `400` | Body inválido ou auto-referência (`INVALID_CATEGORY`). |
| `401` | Sessão ausente ou inválida. |
| `404` | `CATEGORY_NOT_FOUND` (categoria não encontrada) ou `CATEGORY_PARENT_NOT_FOUND` (categoria pai não encontrada/gerenciável). |
| `409` | `CATEGORY_NOT_MANAGEABLE` — categoria arquivada, sistêmica ou técnica. |
| `409` | `CATEGORY_UPDATE_EMPTY` — nenhum campo enviado. |
| `409` | `CATEGORY_PARENT_ARCHIVED` — nova categoria pai arquivada. |
| `409` | `CATEGORY_PARENT_TYPE_MISMATCH` — tipo da categoria difere do tipo da nova pai. |
| `409` | `CATEGORY_HIERARCHY_DEPTH_EXCEEDED` — novo pai é subcategoria ou raiz origem possui subcategorias. |
| `409` | `CATEGORY_NAME_ALREADY_EXISTS` — nome canônico duplicado no escopo alvo. |
