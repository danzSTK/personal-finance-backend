---
area: budgets
type: integration
status: current
related:
  - ./README.md
  - ./get-budgets-overview.md
  - ./copy-budgets.md
  - ../errors.md
  - ../response-objects.md
---

# Gerenciar Orçamentos (`POST`, `PATCH`, `DELETE /budgets`)

Este guia cobre a criação, atualização de limite e exclusão de orçamentos mensais.

> **Importante:** `POST /budgets` e `PATCH /budgets/:id` retornam o recurso enxuto `BudgetResponseDto` (`object: "budget.item"`), sem métricas de consumo nem resumo `Safe-to-Spend`. Após criar, editar ou excluir um orçamento, revalide [`GET /budgets?yearMonth=YYYY-MM`](./get-budgets-overview.md).

---

## 1. Criar Orçamento (`POST /budgets`)

Cria um orçamento mensal para uma categoria raiz ou subcategoria do usuário autenticado.

### Regras de Elegibilidade e Hierarquia

- A categoria deve pertencer ao usuário, ser gerenciável (`isSystem = false`), ser do tipo `EXPENSE` e estar ativa (`isArchived = false`).
- Deve haver no máximo 1 orçamento por `(userId, categoryId, yearMonth)`.
- Sempre que a Categoria Pai possuir orçamento na mesma competência, deve valer:
  $$\sum_{c \in \text{budgetedChildren}(P, M)} L_c \le L_P$$
- Permitido em qualquer competência válida (`PAST`, `CURRENT` ou `FUTURE`).

### Request (`CreateBudgetDto`)

```http
POST /budgets
Content-Type: application/json
```

```json
{
  "categoryId": "5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
  "yearMonth": "2026-12",
  "limitCents": 50000
}
```

### Glossário do Request (`CreateBudgetDto`)

| Campo | Tipo | Obrigatório | Unidade / Formato | Regra |
| --- | --- | :---: | --- | --- |
| `categoryId` | `string (uuid)` | Sim | UUID v4 | Identificador da categoria raiz ou subcategoria `EXPENSE` ativa e gerenciável. |
| `yearMonth` | `string` | Sim | `YYYY-MM` | Competência mensal no formato estrito `^[1-9][0-9]{3}-(0[1-9]|1[0-2])$` (ano `1000`–`9999`, mês `01`–`12`). |
| `limitCents` | `integer` | Sim | Centavos | Inteiro estritamente positivo (`1 <= limitCents <= Number.MAX_SAFE_INTEGER`). Ex.: `50000` = R$ 500,00. |

### Response (`201 Created` — `BudgetResponseDto`)

```json
{
  "object": "budget.item",
  "id": "7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a",
  "categoryId": "5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
  "yearMonth": "2026-12",
  "limitCents": 50000,
  "createdAt": "2026-12-01T12:00:00.000Z",
  "updatedAt": "2026-12-01T12:00:00.000Z"
}
```

---

## 2. Atualizar Limite (`PATCH /budgets/:id`)

Atualiza o teto (`limitCents`) de um orçamento existente. `categoryId` e `yearMonth` são imutáveis após a criação.

### Regras

- A categoria vinculada ainda deve estar ativa (`isArchived = false`) e elegível (`EXPENSE`, `isSystem = false`).
- Para Categoria Pai, o novo `limitCents` não pode ser menor que a soma atual das subcategorias orçadas no mesmo mês.
- Para Subcategoria, a soma do novo `limitCents` com o das irmãs orçadas no mesmo mês não pode ultrapassar o `limitCents` da Categoria Pai (quando a Pai tiver orçamento no mês).

### Request (`UpdateBudgetDto`)

```http
PATCH /budgets/7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a
Content-Type: application/json
```

```json
{
  "limitCents": 65000
}
```

### Glossário do Request (`UpdateBudgetDto`)

| Campo | Tipo | Obrigatório | Unidade | Regra |
| --- | --- | :---: | --- | --- |
| `limitCents` | `integer` | Sim | Centavos | Novo teto mensal inteiro estritamente positivo (`1 <= limitCents <= Number.MAX_SAFE_INTEGER`). |

### Response (`200 OK` — `BudgetResponseDto`)

```json
{
  "object": "budget.item",
  "id": "7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a",
  "categoryId": "5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
  "yearMonth": "2026-12",
  "limitCents": 65000,
  "createdAt": "2026-12-01T12:00:00.000Z",
  "updatedAt": "2026-12-05T14:20:00.000Z"
}
```

---

## 3. Excluir Orçamento (`DELETE /budgets/:id`)

Remove fisicamente o orçamento do usuário autenticado.

- Permitido para **qualquer competência** (`PAST`, `CURRENT` ou `FUTURE`).
- Permitido **inclusive quando a categoria está arquivada** (`isArchived = true`), permitindo ao usuário limpar orçamentos antigos para liberar exclusão simples ou merge da categoria.
- Não apaga nem altera transações da categoria.

### Request

```http
DELETE /budgets/7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a
```

### Response

`204 No Content` (sem body).

---

## Glossário da Resposta (`BudgetResponseDto`)

| Campo | Tipo | Unidade / Formato | Descrição |
| --- | --- | --- | --- |
| `object` | `string` | `"budget.item"` | Discriminador fixo de um item de orçamento persistido. |
| `id` | `string (uuid)` | UUID | Identificador único do orçamento. |
| `categoryId` | `string (uuid)` | UUID | Identificador da categoria vinculada. |
| `yearMonth` | `string` | `YYYY-MM` | Competência mensal do orçamento. |
| `limitCents` | `integer` | Centavos | Teto mensal configurado em centavos inteiros positivos. |
| `createdAt` | `string` | ISO 8601 UTC | Instante de criação do registro. |
| `updatedAt` | `string` | ISO 8601 UTC | Instante da última atualização do registro. |

---

## Erros e Payloads de Conflito (`details`)

| HTTP | `code` | Rotas | Quando ocorre | `details` |
| :---: | --- | --- | --- | --- |
| `400` | `VALIDATION_ERROR` | `POST`, `PATCH`, `DELETE` | UUID inválido, campo extra, `yearMonth` inválido ou `limitCents` fora de `1..MAX_SAFE_INTEGER`. | `{ fields: [...] }` |
| `400` | `INVALID_BUDGET` | `POST`, `PATCH` | Violação de invariante de domínio em `Budget`. | `null` |
| `404` | `BUDGET_CATEGORY_NOT_FOUND` | `POST`, `PATCH` | `categoryId` não existe ou pertence a outro usuário. | `null` |
| `404` | `BUDGET_NOT_FOUND` | `PATCH`, `DELETE` | Orçamento não existe ou pertence a outro usuário (proteção anti-IDOR). | `null` |
| `422` | `AGGREGATE_AMOUNT_OUT_OF_RANGE` | `POST`, `PATCH` | Soma dos limites das subcategorias fora da faixa de inteiro seguro. | `null` |
| `409` | `BUDGET_ALREADY_EXISTS` | `POST` | Já existe orçamento para `(userId, categoryId, yearMonth)`. | `null` |
| `409` | `BUDGET_CATEGORY_INELIGIBLE` | `POST`, `PATCH` | Categoria não é `EXPENSE` gerenciável (`INCOME`, `INVESTMENT`, `TRANSFER`, `ADJUSTMENT` ou `isSystem = true`). | `null` |
| `409` | `BUDGET_CATEGORY_ARCHIVED` | `POST`, `PATCH` | Categoria vinculada está arquivada (`isArchived = true`). | `null` |
| `409` | `BUDGET_PARENT_LIMIT_EXCEEDED` | `POST`, `PATCH` | Limite da subcategoria somado às irmãs ultrapassaria o teto da Categoria Pai no mesmo mês. | `{ parentCategoryId, parentLimitCents, currentChildrenSumCents, requestedLimitCents, availableForChildrenCents }` |
| `409` | `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM` | `POST`, `PATCH` | Limite da Categoria Pai é menor que a soma das subcategorias já orçadas no mesmo mês. | `{ childrenSumCents, requestedLimitCents, deficitCents }` |

### Exemplo de `409 BUDGET_PARENT_LIMIT_EXCEEDED`

```json
{
  "statusCode": 409,
  "code": "BUDGET_PARENT_LIMIT_EXCEEDED",
  "message": "Subcategory budgets total exceeds the parent category budget limit.",
  "path": "/budgets",
  "timestamp": "2026-12-03T12:00:00.000Z",
  "details": {
    "parentCategoryId": "5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
    "parentLimitCents": 50000,
    "currentChildrenSumCents": 35000,
    "requestedLimitCents": 20000,
    "availableForChildrenCents": 15000
  }
}
```

### Exemplo de `409 BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM`

```json
{
  "statusCode": 409,
  "code": "BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM",
  "message": "Parent budget limit cannot be lower than the sum of subcategory budgets.",
  "path": "/budgets/7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a",
  "timestamp": "2026-12-03T12:05:00.000Z",
  "details": {
    "childrenSumCents": 45000,
    "requestedLimitCents": 40000,
    "deficitCents": 5000
  }
}
```

## cURL

```bash
# Criar orçamento
curl -X POST http://localhost:3000/budgets \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -d '{"categoryId":"5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2","yearMonth":"2026-12","limitCents":50000}'

# Atualizar limite
curl -X PATCH http://localhost:3000/budgets/7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -d '{"limitCents":65000}'

# Excluir orçamento
curl -X DELETE http://localhost:3000/budgets/7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a \
  -b cookies.txt
```
