---
area: categories
type: integration
status: current
endpoint: PATCH /categories/:id/unarchive
---

# Unarchive Category

Desarquiva uma categoria gerenciável.

```http
PATCH /categories/:id/unarchive
```

## Regras

- categoria sistêmica ou técnica não pode ser desarquivada por esta rota (`409 CATEGORY_NOT_MANAGEABLE`);
- **hierarquia (sem cascata):** uma subcategoria não pode ser desarquivada enquanto sua categoria pai estiver arquivada (`409 CATEGORY_PARENT_ARCHIVED`);
- desarquivar uma categoria raiz **não** desarquiva automaticamente suas subcategorias;
- a unicidade de nome canônico é validada no escopo do pai atual (`userId + type + parentId + name`): se já existir categoria ativa equivalente nesse escopo, retorna `409 CATEGORY_NAME_ALREADY_EXISTS`;
- operação não retorna body.

## Respostas

| Status | Código / Quando |
|---:|---|
| `204` | Categoria desarquivada |
| `400` | `:id` não é um UUID válido (`BAD_REQUEST`); a rota não consulta o banco. |
| `401` | Sessão ausente ou inválida |
| `404` | `CATEGORY_NOT_FOUND` (categoria não encontrada) ou `CATEGORY_PARENT_NOT_FOUND` (pai da subcategoria não encontrado/gerenciável) |
| `409` | `CATEGORY_NOT_MANAGEABLE`, `CATEGORY_PARENT_ARCHIVED` ou `CATEGORY_NAME_ALREADY_EXISTS` |
