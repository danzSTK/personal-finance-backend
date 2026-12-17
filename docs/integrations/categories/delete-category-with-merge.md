---
area: categories
type: integration
status: current
endpoint: POST /categories/:id/delete-with-merge
---

# Delete Category With Merge

Move todas as transactions da categoria origem para outra categoria e deleta a origem.

```http
POST /categories/:id/delete-with-merge
```

## Body

```json
{
  "targetCategoryId": "0cc2f492-0f76-4df7-9c2d-170710951ab9"
}
```

## Regras

- origem e destino precisam pertencer ao usuário autenticado;
- origem não pode ser sistêmica ou técnica;
- **hierarquia:** se a categoria origem for uma categoria raiz e possuir qualquer subcategoria vinculada (ativa ou arquivada), a operação é bloqueada com `409 CATEGORY_HAS_SUBCATEGORIES`;
- destino precisa ser uma categoria ativa e gerenciável (pode ser outra categoria raiz ou outra subcategoria do mesmo `type`);
- uma subcategoria pode sofrer merge para qualquer categoria ativa compatível do mesmo `userId` e mesmo `type` — inclusive outra subcategoria, outra raiz ou a **própria categoria pai**;
- destino não pode ser a própria origem;
- destino precisa ter o mesmo `type` da origem;
- a operação é atômica: move todas as transactions e deleta a origem, ou não faz nada.

## UX Recomendada

Quando o frontend detectar que a categoria possui transactions, exiba um fluxo de confirmação pedindo a categoria destino (impedindo o envio caso a categoria raiz ainda possua subcategorias).

Depois de sucesso:

- remova a categoria origem do cache local;
- recarregue a lista de categorias;
- se houver tela de transactions aberta, recarregue a lista de transactions.

## Respostas

| Status | Código / Quando |
|---:|---|
| `204` | Transactions movidas e categoria deletada |
| `400` | Body inválido ou `:id` que não é UUID (`BAD_REQUEST`) |
| `401` | Sessão ausente ou inválida |
| `404` | `CATEGORY_NOT_FOUND` — categoria origem não encontrada ou não gerenciável |
| `409` | `CATEGORY_HAS_SUBCATEGORIES` (origem possui subcategorias) ou `CATEGORY_INVALID_MERGE` (destino inválido, arquivado, incompatível ou igual à origem) |
