---
area: transactions
feature: amount-limits
type: spec-tasks
status: current
last_reviewed: 2026-12-22
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tarefas — teto de R$ 1 bilhão e códigos `422` de limite de valores

## Wave 1 — Shared, schemas e formulários (execução em paralelo por escopo disjunto)

- [x] 1. Criar `src/shared/config/monetary.ts` (`MAX_MONETARY_AMOUNT_CENTS = 100_000_000_000` e mensagens de erro) e registrar `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` e `AGGREGATE_AMOUNT_OUT_OF_RANGE` em `src/shared/errors/apiErrorCodes.ts`, `resolveApiError.ts` e `queryRetry.ts`, com testes em `resolveApiError.test.ts` e `queryRetry.test.ts`
- [x] 2. Adotar `MAX_MONETARY_AMOUNT_CENTS` em `src/features/accounts/schemas/account.schema.ts` e `src/features/fiscal-notes/schemas/fiscalNoteImport.schema.ts` (preservando `budget.schema.ts` inalterado), com testes em `account.schema.test.ts` e `fiscalNoteImport.schema.test.ts`
- [x] 3. Adotar `MAX_MONETARY_AMOUNT_CENTS` em `transaction.schema.ts` (com factories `createTransactionFormSchema` e `createTransactionConfirmSchema` permitindo valor legado inalterado), `balanceAdjustment.schema.ts`, `balanceAdjustment.utils.ts` (`computeTargetBalanceDelta`), `BalanceAdjustmentPreview.tsx`, `transaction.utils.ts` (`buildConfirmTransactionDto` com suporte a diff-only), `TransactionFormSheet.tsx`, `TransactionConfirmSheet.tsx` e `TransactionsStatePanels.tsx`
- [x] 4. Cobrir transações, reajuste de saldo, edição de lançamento legado acima do teto, `422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED` e `422 AGGREGATE_AMOUNT_OUT_OF_RANGE` nos testes de `transactions` (`transactionTransfer.test.ts`, `balanceAdjustment.utils.test.ts`, `TransactionFormSheet.test.tsx`, `BalanceAdjustmentSheet.test.tsx`, `TransactionsStatePanels.test.tsx`)

## Wave 2 — Documentação viva e verificação final

- [x] 5. Atualizar documentação viva (`src/features/transactions/AGENTS.md`, `src/shared/AGENTS.md`, `docs/architecture/api-error-handling.md`, `docs/README.md`, `docs/transactions/{concepts/transaction-model-and-types,flows/balance-adjustment,reference/api-and-contracts}.md`, `docs/accounts/concepts/balance-and-period-summary.md`, `docs/fiscal-notes/reference/api-and-error-codes.md`)
- [x] 6. Revisar diffs completos, executar `npm run lint`, suíte completa (`vitest`) e `npm run build`, marcar spec como `current` e finalizar entrega (commits, PRs e fechamento da issue danzSTK/personal-finance-frontend#21)
