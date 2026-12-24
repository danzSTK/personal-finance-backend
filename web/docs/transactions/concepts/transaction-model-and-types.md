---
area: transactions
type: concept
status: current
last_reviewed: 2026-12-24
related:
  - ../README.md
  - ../flows/list-filter-and-kpis.md
  - ../flows/create-edit-and-transfer.md
  - ../flows/confirm-and-delete-transaction.md
  - ../decisions/transfer-cannot-be-deleted.md
  - ../../specs/transactions/amount-limits/specs/requirements.md
---

# Modelo de Transação, Tipos, Status, Centavos e `DateOnly`

Uma transação representa um lançamento financeiro vinculado a uma conta (`accountId`) — e a uma conta de destino (`destinationAccountId`) no caso de `TRANSFER` — cujo impacto no saldo depende do tipo e do status efetivado.

## Tipos (`TransactionType`) e Visões (`TransactionView`)

| `TransactionType` | Rótulo | Exposto em `TransactionView` / Formulário? | Regras de vínculo |
| --- | --- | --- | --- |
| `EXPENSE` | `Despesa` | Sim (view `EXPENSE` e formulário) | Exige `categoryId` ativa do tipo `EXPENSE`; único tipo elegível para vínculo 1:1 de NFC-e (`hasFiscalNote?: boolean`) |
| `INCOME` | `Receita` | Sim (view `INCOME` e formulário) | Exige `categoryId` ativa do tipo `INCOME` |
| `TRANSFER` | `Transferência` | Sim (view `TRANSFER` e formulário) | Omite `categoryId`; exige `destinationAccountId !== accountId` e ao menos 2 contas ativas; não deletável; não aceita anexos |
| `ADJUSTMENT` | `Ajuste` | Sim (view `ADJUSTMENT`, `BalanceAdjustmentSheet` e edição em `TransactionFormSheet`) | Categoria técnica gerenciada pelo backend; exige `direction` (`INCREASE` \| `DECREASE`) e `description` não vazia no ajuste manual e na edição; não aceita anexos |

- Na visão `ALL`, o frontend omite `type` em `GET /transactions` e recebe `summary.object === 'transaction_summary.overview'` (receitas e despesas).
- Nas visões específicas (`EXPENSE`, `INCOME`, `TRANSFER`, `ADJUSTMENT`), envia `type` e recebe `summary.object === 'transaction_summary.type'`.

## Status Persistido vs. Derivado

| Status | Origem | Significado no produto |
| --- | --- | --- |
| `EFFECTIVE` | Persistido (`status === 'EFFECTIVE'`) | Lançamento efetivado (`Efetuada`); impacta saldo atual |
| `PENDING` | Persistido (`status === 'PENDING'`) | Lançamento futuro ou do dia ainda não efetivado (`Pendente`) |
| `OVERDUE` | Derivado em `getTransactionDerivedStatus(transaction, today)` | `status !== 'EFFECTIVE' && effectiveAt === null && isPastDateOnly(date, today)` (`Atrasada`) |

- `PATCH /transactions/:id` **nunca** altera `status`; somente `PATCH /transactions/:id/confirm` promove `PENDING` → `EFFECTIVE`.
- O `type` é imutável depois da criação: `PATCH /transactions/:id` e `PATCH /transactions/:id/confirm` não aceitam `type` (`400 VALIDATION_ERROR`). Para corrigir um tipo errado, exclua o lançamento e crie outro; uma `TRANSFER` não pode ser excluída e é corrigida com uma transferência no sentido contrário.

## Valor Monetário (`amountCents` e `targetBalanceCents`)

- Em transações (`INCOME`, `EXPENSE`, `TRANSFER`, `ADJUSTMENT`), `amountCents` é sempre inteiro seguro estritamente positivo (`> 0`), editado via `CurrencyInput` cent-first (`123` → `R$ 1,23`), com teto de **`100_000_000_000` centavos (R$ 1 bilhão — `MAX_MONETARY_AMOUNT_CENTS` em `src/shared/config/monetary.ts`)** para qualquer valor novo ou alterado. A direção financeira é dada pelo `type` (e `direction` em `ADJUSTMENT`), nunca por valor negativo no payload.
- **Compatibilidade com registros legados acima de R$ 1 bilhão:** ao editar (`TransactionFormSheet`) ou confirmar (`TransactionConfirmSheet`) uma transação já persistida com `amountCents > 100_000_000_000` sem alterar o campo de valor, `createTransactionFormSchema(originalAmountCents)` e `createTransactionConfirmSchema(originalAmountCents)` permitem o envio (mantendo a faixa de inteiro seguro positivo) e os payloads diff-only (`PATCH /transactions/:id` e `PATCH /transactions/:id/confirm`) **omitem `amountCents`**. Se o usuário alterar o valor para outro montante acima de R$ 1 bilhão, o formulário bloqueia o envio com a mensagem de teto máximo (`MAX_MONETARY_AMOUNT_ERROR_MESSAGE`).
- Em `POST /transactions/balance-adjustments`, `targetBalanceCents` aceita inteiros seguros **negativos, zero (`0`) ou positivos** (`Number.MIN_SAFE_INTEGER`..`Number.MAX_SAFE_INTEGER`) via `CurrencyInput` com `allowNegative` e controle explícito de sinal `+`/`−`, enquanto a diferença (`|targetBalanceCents - currentCents|`) respeita o teto de `100_000_000_000` centavos.
- Exibição: `.numeric` obrigatório; `INCOME` usa `text-state-income` com prefixo `+`, `EXPENSE` usa `text-state-expense`, `TRANSFER` usa `text-foreground`, e `ADJUSTMENT` usa `direction`: `INCREASE` (`+`, `text-state-income`, `Acréscimo`) ou `DECREASE` (`−`, `text-state-expense`, `Redução`).

## Contrato Temporal (`DateOnly` vs. `Instant`)

- **Datas civis (`DateOnly`, `YYYY-MM-DD`):** `transaction.date`, `dateFrom` e `dateTo`. Validadas por `isValidDateOnly` (respeitando dias do mês e ano bissexto) e exibidas via `formatDateOnlyForDisplay` (`dd/MM/yyyy`), sem jamais passar por `new Date(...).toISOString()`.
- **Instantes UTC (`Instant`):** `createdAt`, `updatedAt` e `effectiveAt`, formatados para exibição local por `formatTransactionTimestamp` (`formatDateTime`).
- **Descrição / Motivo:** máximo de 500 caracteres. Opcional em receitas, despesas, transferências e no reajuste por saldo alvo (normalizada para `null`, com fallback `"Reajuste de saldo"` no backend); obrigatória para ajuste manual (`BalanceAdjustmentSheet`) e edição de `ADJUSTMENT` (`TransactionFormSheet`). Fallback visual na listagem: `Sem descrição`.
- **Vínculo com NFC-e (`hasFiscalNote?: boolean`):** indicador booleano leve retornado pela API na listagem e detalhes. Somente `EXPENSE` pode ter `hasFiscalNote === true`; enquanto a nota estiver ativa, o tipo da transação não pode ser alterado para fora de `EXPENSE` e a exclusão da transação remove também a nota vinculada no backend (detalhes em [`fiscal-notes`](../../fiscal-notes/concepts/nfce-ce-and-shopping-list.md)).
