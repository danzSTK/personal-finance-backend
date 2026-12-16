---
area: budgets
type: integration
status: current
method: GET
path: /budgets
related:
  - ./README.md
  - ./manage-budgets.md
  - ./copy-budgets.md
  - ../../budgets/decisions/monthly-budgets.md
  - ../response-objects.md
  - ../date-and-time.md
---

# GET /budgets (Painel Mensal e Safe-to-Spend)

Retorna o painel analítico unificado (`object: "budget.overview"`) para a competência mensal consultada, contendo contexto de calendário no fuso do usuário (`calendar`), resumo financeiro discriminado conforme a competência (`CURRENT`, `PAST` ou `FUTURE`) e a árvore hierárquica de orçamentos (`items[]`) com consumo realizado (`EFFECTIVE`), agendado (`PENDING`), classificação de Pacing e projeção mínima da categoria.

## Request

```http
GET /budgets
GET /budgets?yearMonth=2026-12
```

### Query Parameters

| Parâmetro | Tipo | Obrigatório | Regra / Default |
| --- | --- | :---: | --- |
| `yearMonth` | `string` | Não | Formato estrito `YYYY-MM` (`^[1-9][0-9]{3}-(0[1-9]|1[0-2])$`, ano `1000`–`9999`, mês `01`–`12`). Quando omitido, o backend resolve automaticamente o mês corrente no fuso horário do perfil do usuário (`users.timezone`, default `'America/Sao_Paulo'`). |

---

## Exemplos de Response (`200 OK`)

### 1. Competência Atual (`periodType: "CURRENT"`)

```json
{
  "object": "budget.overview",
  "yearMonth": "2026-12",
  "periodType": "CURRENT",
  "calendar": {
    "timezone": "America/Sao_Paulo",
    "referenceDate": "2026-12-03",
    "daysInMonth": 31,
    "dayOfMonth": 3,
    "remainingDays": 29,
    "timeElapsedRatio": 0.0968
  },
  "summary": {
    "object": "budget.summary.current",
    "operationalBalanceCents": 150000,
    "reserveBalanceCents": 20000,
    "totalBudgetedCents": 70000,
    "pendingExpensesCents": 20000,
    "unspentBudgetsCents": 62000,
    "committedTotalCents": 82000,
    "safeToSpendCents": 68000,
    "pendingIncomeCents": 40000,
    "projectedSafeToSpendCents": 108000
  },
  "items": [
    {
      "object": "budget.item",
      "id": "7f9c2b8a-9c5b-4a34-9d5e-2e3f6c9d1b4a",
      "categoryId": "5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
      "yearMonth": "2026-12",
      "limitCents": 50000,
      "spentEffectiveCents": 12000,
      "committedPendingCents": 8000,
      "consumedTotalCents": 20000,
      "remainingCents": 30000,
      "exceededCents": 0,
      "consumedRatio": 0.4,
      "status": "WARNING",
      "dailyAllowanceCents": 1034,
      "transactionCount": 4,
      "averageTicketCents": 5000,
      "subcategoriesAllocatedCents": 5000,
      "subcategoriesUnallocatedCents": 45000,
      "category": {
        "id": "5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
        "displayName": "Alimentação",
        "colorToken": "ORANGE",
        "iconKey": "UTENSILS",
        "isArchived": false,
        "parent": null
      },
      "subcategories": [
        {
          "object": "budget.item",
          "id": "9b41d0f3-8a2c-4c8d-9e77-112233445566",
          "categoryId": "a2c8e1f0-4b3a-4e2f-9d10-1b2c3d4e5f60",
          "yearMonth": "2026-12",
          "limitCents": 5000,
          "spentEffectiveCents": 3000,
          "committedPendingCents": 0,
          "consumedTotalCents": 3000,
          "remainingCents": 2000,
          "exceededCents": 0,
          "consumedRatio": 0.6,
          "status": "WARNING",
          "dailyAllowanceCents": 68,
          "transactionCount": 3,
          "averageTicketCents": 1000,
          "subcategoriesAllocatedCents": null,
          "subcategoriesUnallocatedCents": null,
          "category": {
            "id": "a2c8e1f0-4b3a-4e2f-9d10-1b2c3d4e5f60",
            "displayName": "Energéticos",
            "colorToken": "AMBER",
            "iconKey": "ZAP",
            "isArchived": false,
            "parent": {
              "id": "5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
              "displayName": "Alimentação",
              "colorToken": "ORANGE",
              "iconKey": "UTENSILS",
              "isArchived": false
            }
          },
          "subcategories": [],
          "createdAt": "2026-12-01T12:00:00.000Z",
          "updatedAt": "2026-12-01T12:00:00.000Z"
        }
      ],
      "createdAt": "2026-12-01T12:00:00.000Z",
      "updatedAt": "2026-12-01T12:00:00.000Z"
    }
  ]
}
```

### 2. Competência Passada (`periodType: "PAST"`)

```json
{
  "object": "budget.overview",
  "yearMonth": "2026-11",
  "periodType": "PAST",
  "calendar": {
    "timezone": "America/Sao_Paulo",
    "referenceDate": "2026-12-03",
    "daysInMonth": 30,
    "dayOfMonth": 30,
    "remainingDays": 0,
    "timeElapsedRatio": 1
  },
  "summary": {
    "object": "budget.summary.past",
    "totalBudgetedCents": 70000,
    "totalSpentEffectiveCents": 65000,
    "totalCommittedPendingCents": 0,
    "totalConsumedCents": 65000,
    "totalRemainingCents": 8000,
    "totalExceededCents": 3000,
    "netVarianceCents": 5000,
    "budgetsCount": 3,
    "exceededBudgetsCount": 1
  },
  "items": []
}
```

*(Quando houver orçamentos em `PAST`, cada item em `items[]` retorna `dailyAllowanceCents: null`.)*

### 3. Competência Futura (`periodType: "FUTURE"`)

```json
{
  "object": "budget.overview",
  "yearMonth": "2027-01",
  "periodType": "FUTURE",
  "calendar": {
    "timezone": "America/Sao_Paulo",
    "referenceDate": "2026-12-03",
    "daysInMonth": 31,
    "dayOfMonth": 0,
    "remainingDays": 0,
    "timeElapsedRatio": 0
  },
  "summary": {
    "object": "budget.summary.future",
    "totalBudgetedCents": 70000,
    "unspentBudgetsCents": 62000,
    "pendingExpensesCents": 20000,
    "plannedOutflowCents": 82000,
    "pendingIncomeCents": 350000,
    "plannedBalanceCents": 268000
  },
  "items": []
}
```

*(Quando houver orçamentos em `FUTURE`, cada item em `items[]` retorna `dailyAllowanceCents: null`.)*

---

## Glossário Completo de Campos (PT-BR)

### Raiz (`budget.overview`)

| Campo | Tipo | Unidade / Formato | Descrição e Regra |
| --- | --- | --- | --- |
| `object` | `string` | `"budget.overview"` | Discriminador fixo do painel mensal consolidado. |
| `yearMonth` | `string` | `YYYY-MM` | Competência mensal retornada (ex.: `"2026-12"`). |
| `periodType` | `enum` | `CURRENT \| PAST \| FUTURE` | Classificação da competência consultada frente à data civil atual no `timezone` do usuário. |
| `calendar` | `object` | `BudgetCalendarDto` | Contexto de calendário usado na competência consultada. |
| `summary` | `object` | Discriminado por `summary.object` | Resumo financeiro da competência (`budget.summary.current`, `budget.summary.past` ou `budget.summary.future`). |
| `items` | `array` | `BudgetOverviewItemDto[]` | Árvore hierárquica ordenada por `category.sortOrder ASC`, `category.displayName ASC`, `createdAt ASC`. Inclui no topo as categorias raiz orçadas (com `subcategories[]`) **e** subcategorias orçadas cuja categoria pai não tem orçamento no mês. |

### `calendar` (`BudgetCalendarDto`)

| Campo | Tipo | Unidade / Formato | Descrição e Fórmula |
| --- | --- | --- | --- |
| `timezone` | `string` | Token IANA | Fuso horário oficial do usuário usado pelo backend (default `'America/Sao_Paulo'`). |
| `referenceDate` | `string` | `YYYY-MM-DD` (`DateOnly`) | Data civil de `"hoje"` convertida para `timezone`. |
| `daysInMonth` | `integer` | Dias (`28`–`31`) | Quantidade exata de dias da competência `yearMonth` no calendário gregoriano (respeita anos bissextos). |
| `dayOfMonth` | `integer` | Dias (`0`–`31`) | Dia atual do mês em `CURRENT` (`1..daysInMonth`), `daysInMonth` em `PAST` e `0` em `FUTURE`. |
| `remainingDays` | `integer` | Dias (`0`–`31`) | Em `CURRENT`: `daysInMonth - dayOfMonth + 1` (inclui o dia atual; sempre $\ge 1$). Em `PAST` e `FUTURE`: `0`. |
| `timeElapsedRatio` | `number` | Fração (`0`–`1`) | $\text{Math.round}\left(\frac{\text{dayOfMonth}}{\text{daysInMonth}} \times 10000\right) / 10000$ (apenas exibição; nunca usado no Pacing). |

### `summary` para `CURRENT` (`budget.summary.current`)

Todos os totais monetários de orçamento usam apenas os **envelopes de topo ($E_{\text{top}}$)** (raízes orçadas + subcategorias orçadas sem orçamento na Pai) para evitar dupla contagem.

| Campo | Tipo | Unidade | Descrição e Fórmula |
| --- | --- | --- | --- |
| `object` | `string` | `"budget.summary.current"` | Discriminador do resumo para o mês corrente. |
| `operationalBalanceCents` | `integer` | Centavos | Soma do saldo `EFFECTIVE` (não deletado) das contas operacionais ativas (`BANK` e `CASH` com `isArchived = false` e `includeInTotal = true`). Exclui `INVESTMENT`, `CREDIT_CARD` e arquivadas. |
| `reserveBalanceCents` | `integer` | Centavos | Soma do saldo `EFFECTIVE` das contas de reserva ativas (`INVESTMENT` com `isArchived = false` e `includeInTotal = true`). Informativo separado; **nunca** entra em `safeToSpendCents`. |
| `totalBudgetedCents` | `integer` | Centavos | $\sum_{e \in E_{\text{top}}} e.\text{limitCents}$ — soma dos tetos configurados nos envelopes de topo. |
| `pendingExpensesCents` | `integer` | Centavos | Soma de despesas `EXPENSE` com status `PENDING` (`deleted_at IS NULL`) até o último dia do mês (`date <= monthEnd`) em contas operacionais ativas (`BANK` / `CASH`, `includeInTotal = true`). Inclui pendências atrasadas de meses anteriores ainda em aberto. |
| `unspentBudgetsCents` | `integer` | Centavos | $\sum_{e \in E_{\text{top}}} e.\text{remainingCents}$ — soma do que ainda falta gastar dentro dos limites dos envelopes de topo (já desconta despesas `EFFECTIVE` e `PENDING` do mês nas categorias orçadas). |
| `committedTotalCents` | `integer` | Centavos | `pendingExpensesCents + unspentBudgetsCents` — total comprometido sem dupla contagem entre pendências e orçamentos. |
| `safeToSpendCents` | `integer` | Centavos | `operationalBalanceCents - committedTotalCents` — **Saldo Livre de Verdade**. Pode ser negativo (sem clamp para zero) quando os compromissos excedem o saldo operacional atual. |
| `pendingIncomeCents` | `integer` | Centavos | Soma de receitas `INCOME` com status `PENDING` (`deleted_at IS NULL`) até `date <= monthEnd` em contas operacionais ativas (`BANK` / `CASH`, `includeInTotal = true`). |
| `projectedSafeToSpendCents` | `integer` | Centavos | `safeToSpendCents + pendingIncomeCents` — saldo livre projetado ao fim do mês caso todas as receitas pendentes se efetivem. |

### `summary` para `PAST` (`budget.summary.past`)

| Campo | Tipo | Unidade | Descrição e Fórmula |
| --- | --- | --- | --- |
| `object` | `string` | `"budget.summary.past"` | Discriminador do resumo histórico de mês encerrado. |
| `totalBudgetedCents` | `integer` | Centavos | $\sum_{e \in E_{\text{top}}} e.\text{limitCents}$ |
| `totalSpentEffectiveCents` | `integer` | Centavos | $\sum_{e \in E_{\text{top}}} e.\text{spentEffectiveCents}$ |
| `totalCommittedPendingCents` | `integer` | Centavos | $\sum_{e \in E_{\text{top}}} e.\text{committedPendingCents}$ (transparência para despesas que permaneceram `PENDING` no mês passado). |
| `totalConsumedCents` | `integer` | Centavos | `totalSpentEffectiveCents + totalCommittedPendingCents` |
| `totalRemainingCents` | `integer` | Centavos | $\sum_{e \in E_{\text{top}}} e.\text{remainingCents}$ (soma das sobras dos envelopes de topo dentro do teto). |
| `totalExceededCents` | `integer` | Centavos | $\sum_{e \in E_{\text{top}}} e.\text{exceededCents}$ (soma dos estouros dos envelopes de topo acima do teto). |
| `netVarianceCents` | `integer` | Centavos | `totalBudgetedCents - totalConsumedCents` (`= totalRemainingCents - totalExceededCents`). Positivo = economia líquida; negativo = estouro líquido. |
| `budgetsCount` | `integer` | Quantidade | Quantidade total de orçamentos configurados no mês (categorias raiz + subcategorias). |
| `exceededBudgetsCount` | `integer` | Quantidade | Quantidade total de orçamentos no mês (categorias raiz + subcategorias) que encerraram com `status === "EXCEEDED"`. |

### `summary` para `FUTURE` (`budget.summary.future`)

| Campo | Tipo | Unidade | Descrição e Fórmula |
| --- | --- | --- | --- |
| `object` | `string` | `"budget.summary.future"` | Discriminador do resumo de planejamento futuro. |
| `totalBudgetedCents` | `integer` | Centavos | $\sum_{e \in E_{\text{top}}} e.\text{limitCents}$ |
| `unspentBudgetsCents` | `integer` | Centavos | $\sum_{e \in E_{\text{top}}} e.\text{remainingCents}$ (já descontando despesas `PENDING` agendadas dentro do mês futuro). |
| `pendingExpensesCents` | `integer` | Centavos | Soma de despesas `EXPENSE` `PENDING` (`deleted_at IS NULL`) em contas operacionais ativas estritamente dentro do mês futuro (`date >= monthStart AND date <= monthEnd`). Não inclui pendências atrasadas do passado. |
| `plannedOutflowCents` | `integer` | Centavos | `pendingExpensesCents + unspentBudgetsCents` — saída total planejada sem dupla contagem. |
| `pendingIncomeCents` | `integer` | Centavos | Soma de receitas `INCOME` `PENDING` (`deleted_at IS NULL`) em contas operacionais ativas estritamente dentro de `[monthStart, monthEnd]`. |
| `plannedBalanceCents` | `integer` | Centavos | `pendingIncomeCents - plannedOutflowCents` — resultado líquido projetado para a competência futura (pode ser negativo). |

### Cada Item de Orçamento (`BudgetOverviewItemDto`)

| Campo | Tipo | Unidade / Formato | Descrição e Fórmula |
| --- | --- | --- | --- |
| `object` | `string` | `"budget.item"` | Discriminador do item analítico de orçamento. |
| `id` | `string (uuid)` | UUID | Identificador único do registro de orçamento. |
| `categoryId` | `string (uuid)` | UUID | Identificador da categoria raiz ou subcategoria vinculada. |
| `yearMonth` | `string` | `YYYY-MM` | Competência mensal do orçamento. |
| `limitCents` | `integer` | Centavos (`> 0`) | Teto mensal configurado para a categoria. |
| `spentEffectiveCents` | `integer` | Centavos ($\ge 0$) | Soma de despesas `EXPENSE` `EFFECTIVE` (`deleted_at IS NULL`, `[monthStart, monthEnd]`, **todas as contas**). Para Categoria Raiz, agrega toda a subárvore (diretas + todas as subcategorias ativas, arquivadas ou sem orçamento). |
| `committedPendingCents` | `integer` | Centavos ($\ge 0$) | Soma de despesas `EXPENSE` `PENDING` (`deleted_at IS NULL`, `[monthStart, monthEnd]`, **todas as contas**). Para Categoria Raiz, agrega toda a subárvore. |
| `consumedTotalCents` | `integer` | Centavos ($\ge 0$) | `spentEffectiveCents + committedPendingCents` |
| `remainingCents` | `integer` | Centavos ($\ge 0$) | `max(0, limitCents - consumedTotalCents)` |
| `exceededCents` | `integer` | Centavos ($\ge 0$) | `max(0, consumedTotalCents - limitCents)` |
| `consumedRatio` | `number` | Fração ($\ge 0$) | $\text{Math.round}\left(\frac{\text{consumedTotalCents}}{\text{limitCents}} \times 10000\right) / 10000$ (ex.: `0.4` = `40%`, `1.2` = `120%`). |
| `status` | `enum` | `BudgetPacingStatus` | `EXCEEDED \| LIMIT_REACHED \| WARNING \| ON_TRACK` (calculado com `BigInt`). |
| `dailyAllowanceCents` | `integer \| null` | Centavos ou `null` | Em `CURRENT`: `Math.floor(remainingCents / remainingDays)` (piso conservador). Em `PAST` e `FUTURE`: `null`. |
| `transactionCount` | `integer` | Quantidade ($\ge 0$) | Quantidade total de transações `EXPENSE` (`EFFECTIVE + PENDING`) contabilizadas no orçamento (incluindo subárvore na Pai). |
| `averageTicketCents` | `integer` | Centavos ($\ge 0$) | Se `transactionCount === 0`: `0`. Caso contrário: `Math.round(consumedTotalCents / transactionCount)`. |
| `subcategoriesAllocatedCents` | `integer \| null` | Centavos ou `null` | Para Categoria Raiz: soma de `limitCents` das subcategorias orçadas no mês (`0` se nenhuma). Para Subcategoria: `null`. |
| `subcategoriesUnallocatedCents` | `integer \| null` | Centavos ou `null` | Para Categoria Raiz: `limitCents - subcategoriesAllocatedCents` ($\ge 0$). Para Subcategoria: `null`. |
| `category` | `object` | `BudgetCategoryProjectionDto` | Projeção mínima da categoria (`id`, `displayName`, `colorToken`, `iconKey`, `isArchived`, `parent`). |
| `category.parent` | `object \| null` | `BudgetCategoryParentProjectionDto \| null` | Projeção mínima da categoria pai (`id`, `displayName`, `colorToken`, `iconKey`, `isArchived`) quando o item for subcategoria; `null` quando for raiz. |
| `subcategories` | `array` | `BudgetOverviewItemDto[]` | Subcategorias orçadas aninhadas sob esta categoria raiz (sempre `[]` quando o item for subcategoria ou quando não houver filhas orçadas). |
| `createdAt` | `string` | ISO 8601 UTC | Instante de criação do orçamento. |
| `updatedAt` | `string` | ISO 8601 UTC | Instante da última atualização do orçamento. |

---

## Estados de Pacing (`status`)

Avaliados pelo backend em ordem estrita de precedência com aritmética inteira exata em `BigInt`:

| `status` | Regra Matemática Exata | Quando ocorre e Sugestão Visual |
| --- | --- | --- |
| `EXCEEDED` | `consumedTotalCents > limitCents` | Teto ultrapassado (`exceededCents > 0`). Destacar em vermelho. |
| `LIMIT_REACHED` | `consumedTotalCents === limitCents` | Teto cravado em exatamente `100%` (ex.: aluguel/conta fixa paga no dia 1). Exibir como completo sem alarme falso de estouro. |
| `WARNING` | `(consumed >= 80% de limit)` **OU** (em `CURRENT`: `consumed >= 30% de limit` **E** `consumed / limit >= dayOfMonth / daysInMonth + 0.20`) | Alerta de proximidade do teto ou queima acelerada acima do ritmo do mês. Destacar em âmbar/amarelo. |
| `ON_TRACK` | Demais casos | Consumo dentro do ritmo esperado para o mês. Destacar em verde/neutro. |

---

## Erros Possíveis

| HTTP | `code` | Motivo |
| :---: | --- | --- |
| `400` | `VALIDATION_ERROR` | Query `yearMonth` fora do formato `YYYY-MM` ou ano `0000` (ou query param não permitido). |
| `401` | `UNAUTHORIZED` | Sessão ausente, expirada ou inválida. |
| `403` | `EMAIL_VERIFICATION_REQUIRED` | Usuário autenticado ainda não confirmou o e-mail. |
| `422` | `AGGREGATE_AMOUNT_OUT_OF_RANGE` | Soma agregada de consumo/saldos fora da faixa de inteiro seguro (`details: null`). |

## cURL

```bash
# Mês atual no timezone do usuário
curl -X GET http://localhost:3000/budgets -b cookies.txt

# Competência específica
curl -X GET "http://localhost:3000/budgets?yearMonth=2026-12" -b cookies.txt
```
