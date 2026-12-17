---
area: categories
type: integration
status: current
endpoint: DELETE /categories/:id
---

# Delete Category

Remove fisicamente uma categoria sem transações vinculadas.

```http
DELETE /categories/:id
```

## Quando Usar

Use esta rota quando o frontend souber que a categoria não possui transactions.

Se a categoria possui transactions, use [Delete category with merge](./delete-category-with-merge.md).

## Regras

- não deleta categoria sistêmica ou técnica (`409 CATEGORY_NOT_MANAGEABLE`);
- não deleta categoria de outro usuário (`404 CATEGORY_NOT_FOUND`);
- **hierarquia:** não deleta categoria raiz que possua qualquer subcategoria vinculada, seja ativa ou arquivada (`409 CATEGORY_HAS_SUBCATEGORIES`);
- não deleta categoria com transactions vinculadas (`409 CATEGORY_HAS_TRANSACTIONS`);
- pode deletar categoria raiz sem filhas ou subcategoria (ativa ou arquivada), desde que não tenha transactions.

## Respostas

| Status | Código / Quando |
|---:|---|
| `204` | Categoria deletada |
| `400` | `:id` não é um UUID válido (`BAD_REQUEST`); a rota não consulta o banco. |
| `401` | Sessão ausente ou inválida |
| `404` | `CATEGORY_NOT_FOUND` — categoria não encontrada |
| `409` | `CATEGORY_NOT_MANAGEABLE`, `CATEGORY_HAS_SUBCATEGORIES` ou `CATEGORY_HAS_TRANSACTIONS` |
