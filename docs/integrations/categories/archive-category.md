---
area: categories
type: integration
status: current
endpoint: PATCH /categories/:id/archive
---

# Archive Category

Arquiva uma categoria gerenciável.

```http
PATCH /categories/:id/archive
```

## Regras

- categoria arquivada não é editável;
- categoria arquivada não aparece na listagem padrão;
- categoria arquivada pode aparecer com `includeArchived=true`;
- categoria com transações pode ser arquivada;
- categoria sistêmica ou técnica não pode ser arquivada (`409 CATEGORY_NOT_MANAGEABLE`);
- **hierarquia (sem cascata):** categoria raiz que possua ao menos uma subcategoria ativa (`isArchived=false`) **não** pode ser arquivada (`409 CATEGORY_HAS_ACTIVE_SUBCATEGORIES`). Quando todas as subcategorias já estiverem arquivadas (ou não houver filhas), o arquivamento da raiz é permitido.

## Respostas

| Status | Código / Quando |
|---:|---|
| `204` | Categoria arquivada |
| `400` | `:id` não é um UUID válido (`BAD_REQUEST`); a rota não consulta o banco. |
| `401` | Sessão ausente ou inválida |
| `404` | `CATEGORY_NOT_FOUND` — categoria não encontrada |
| `409` | `CATEGORY_NOT_MANAGEABLE` (categoria sistêmica/técnica) ou `CATEGORY_HAS_ACTIVE_SUBCATEGORIES` (raiz possui subcategorias ativas) |
