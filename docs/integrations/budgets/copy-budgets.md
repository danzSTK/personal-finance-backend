---
area: budgets
type: integration
status: current
method: POST
path: /budgets/copy
related:
  - ./README.md
  - ./get-budgets-overview.md
  - ./manage-budgets.md
  - ../errors.md
  - ../response-objects.md
---

# Copiar Orçamentos Entre Meses (`POST /budgets/copy`)

Copia os orçamentos configurados de uma competência de origem (`sourceYearMonth`) para uma competência de destino (`targetYearMonth`) dentro de uma única transação atômica, de forma **idempotente** e **parcialmente segura**: itens arquivados, já existentes no destino ou com conflito hierárquico são pulados sem abortar os demais itens válidos.

## Comportamento e Garantias

1. **Ordem determinística (Pais antes de Filhas):** o backend processa primeiro as Categorias Raiz (ordenadas por `categoryId ASC`) e depois as Subcategorias (`categoryId ASC`). Assim, quando Pai e Filha vêm da origem, a Pai já está garantida no destino antes de validar a Filha.
2. **Idempotência e não sobrescrita:**
   - Se a categoria já tiver orçamento em `targetYearMonth`, o valor existente no destino é preservado e o item entra em `skipped[]` com `reason: "ALREADY_EXISTS"`.
   - Executar a mesma cópia duas vezes seguidas retorna `copiedCount: 0` na segunda execução sem erro.
   - Se `sourceYearMonth` não possuir nenhum orçamento, retorna `200 OK` com todos os contadores em `0` e arrays vazios.
3. **Sem rollover:** copia exatamente o `limitCents` configurado na origem (nunca soma sobras ou estouros do mês anterior).

---

## Request (`CopyBudgetsDto`)

```http
POST /budgets/copy
Content-Type: application/json
```

```json
{
  "sourceYearMonth": "2026-12",
  "targetYearMonth": "2027-01"
}
```

### Glossário do Request (`CopyBudgetsDto`)

| Campo | Tipo | Obrigatório | Formato | Regra |
| --- | --- | :---: | --- | --- |
| `sourceYearMonth` | `string` | Sim | `YYYY-MM` | Competência de origem (`^[1-9][0-9]{3}-(0[1-9]|1[0-2])$`). |
| `targetYearMonth` | `string` | Sim | `YYYY-MM` | Competência de destino (`^[1-9][0-9]{3}-(0[1-9]|1[0-2])$`). Deve ser diferente de `sourceYearMonth` (pode ser posterior ou anterior à origem). |

---

## Response (`200 OK` — `BudgetCopyResultResponseDto`)

```json
{
  "object": "budget.copy_result",
  "sourceYearMonth": "2026-12",
  "targetYearMonth": "2027-01",
  "copiedCount": 1,
  "skippedCount": 2,
  "skippedExistingCount": 1,
  "skippedArchivedCount": 0,
  "skippedConflictCount": 1,
  "copied": [
    {
      "id": "c7b8e9a0-1234-4567-89ab-cdef01234567",
      "categoryId": "5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
      "categoryDisplayName": "Alimentação",
      "yearMonth": "2027-01",
      "limitCents": 50000
    }
  ],
  "skipped": [
    {
      "categoryId": "11112222-3333-4444-8555-666677778888",
      "categoryDisplayName": "Lazer",
      "limitCents": 20000,
      "reason": "ALREADY_EXISTS",
      "message": "A categoria já possui orçamento cadastrado no mês de destino."
    },
    {
      "categoryId": "8a1c3f90-2b4d-4c8e-9a12-3f4e5d6c7b8a",
      "categoryDisplayName": "Mercado",
      "limitCents": 40000,
      "reason": "PARENT_LIMIT_EXCEEDED",
      "message": "A soma das subcategorias ultrapassaria o limite da categoria pai no mês de destino."
    }
  ]
}
```

---

## Glossário Completo de Campos (PT-BR)

### Raiz (`budget.copy_result`)

| Campo | Tipo | Unidade / Formato | Descrição |
| --- | --- | --- | --- |
| `object` | `string` | `"budget.copy_result"` | Discriminador fixo do relatório da cópia mensal. |
| `sourceYearMonth` | `string` | `YYYY-MM` | Competência de origem consultada. |
| `targetYearMonth` | `string` | `YYYY-MM` | Competência de destino gravada. |
| `copiedCount` | `integer` | Quantidade ($\ge 0$) | Total de novos orçamentos criados no destino (`=== copied.length`). |
| `skippedCount` | `integer` | Quantidade ($\ge 0$) | Total de orçamentos da origem ignorados (`=== skipped.length === skippedExistingCount + skippedArchivedCount + skippedConflictCount`). |
| `skippedExistingCount` | `integer` | Quantidade ($\ge 0$) | Itens pulados com motivo `ALREADY_EXISTS`. |
| `skippedArchivedCount` | `integer` | Quantidade ($\ge 0$) | Itens pulados com motivo `ARCHIVED_CATEGORY`. |
| `skippedConflictCount` | `integer` | Quantidade ($\ge 0$) | Itens pulados por conflito hierárquico (`PARENT_LIMIT_EXCEEDED` ou `LIMIT_BELOW_SUBCATEGORIES_SUM`). |
| `copied` | `array` | `BudgetCopyCopiedItemDto[]` | Lista dos orçamentos criados no destino. |
| `skipped` | `array` | `BudgetCopySkippedItemDto[]` | Lista dos orçamentos ignorados com motivo e mensagem explicativa. |

### Itens de `copied[]` (`BudgetCopyCopiedItemDto`)

| Campo | Tipo | Unidade / Formato | Descrição |
| --- | --- | --- | --- |
| `id` | `string (uuid)` | UUID | Identificador do novo orçamento criado em `targetYearMonth`. |
| `categoryId` | `string (uuid)` | UUID | Identificador da categoria copiada. |
| `categoryDisplayName` | `string` | Texto | Nome de exibição da categoria copiada. |
| `yearMonth` | `string` | `YYYY-MM` | Competência mensal de destino. |
| `limitCents` | `integer` | Centavos (`> 0`) | Teto mensal copiado da origem, em centavos. |

### Itens de `skipped[]` (`BudgetCopySkippedItemDto`)

| Campo | Tipo | Unidade / Formato | Descrição |
| --- | --- | --- | --- |
| `categoryId` | `string (uuid)` | UUID | Identificador da categoria cujo orçamento não foi copiado. |
| `categoryDisplayName` | `string` | Texto | Nome de exibição da categoria ignorada. |
| `limitCents` | `integer` | Centavos (`> 0`) | Teto configurado na origem que não pôde ser aplicado no destino. |
| `reason` | `enum` | `BudgetCopySkipReason` | Código estruturado do motivo da omissão (ver tabela abaixo). |
| `message` | `string` | Texto (PT-BR) | Mensagem explicativa pronta para exibição no resumo/toast do frontend. |

---

## Motivos de Omissão (`BudgetCopySkipReason`)

| `reason` | Contador associado | Quando ocorre | Mensagem padrão retornada |
| --- | --- | --- | --- |
| `ALREADY_EXISTS` | `skippedExistingCount` | A categoria já possuía um orçamento cadastrado em `targetYearMonth` (nunca sobrescreve). | `"A categoria já possui orçamento cadastrado no mês de destino."` |
| `ARCHIVED_CATEGORY` | `skippedArchivedCount` | A categoria está arquivada (`isArchived = true`) ou não é mais elegível para novos orçamentos. | `"A categoria está arquivada e não pode receber novos orçamentos na cópia."` |
| `PARENT_LIMIT_EXCEEDED` | `skippedConflictCount` | Ao copiar uma subcategoria, somar seu `limitCents` ao das irmãs no destino ultrapassaria o `limitCents` da Categoria Pai no destino (ex.: a Pai foi ajustada manualmente para baixo em `targetYearMonth`). | `"A soma das subcategorias ultrapassaria o limite da categoria pai no mês de destino."` |
| `LIMIT_BELOW_SUBCATEGORIES_SUM` | `skippedConflictCount` | Ao copiar uma Categoria Pai, seu `limitCents` na origem é menor que a soma dos orçamentos das subcategorias já configuradas manualmente em `targetYearMonth`. | `"O limite da categoria pai na origem é menor que a soma dos orçamentos das subcategorias já existentes no mês de destino."` |

---

## Erros Possíveis

| HTTP | `code` | Quando ocorre |
| :---: | --- | --- |
| `400` | `VALIDATION_ERROR` | `sourceYearMonth` ou `targetYearMonth` fora do formato `YYYY-MM` ou ano `0000`. |
| `400` | `BUDGET_COPY_SAME_MONTH` | `sourceYearMonth === targetYearMonth`. |
| `400` | `INVALID_BUDGET` | Competência inválida detectada na camada de domínio. |
| `401` | `UNAUTHORIZED` | Sessão ausente, expirada ou inválida. |
| `403` | `EMAIL_VERIFICATION_REQUIRED` | Usuário autenticado ainda não confirmou o e-mail. |

## cURL

```bash
curl -X POST http://localhost:3000/budgets/copy \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -d '{"sourceYearMonth":"2026-12","targetYearMonth":"2027-01"}'
```
