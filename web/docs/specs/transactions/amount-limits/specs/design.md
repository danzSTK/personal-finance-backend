---
area: transactions
feature: amount-limits
type: spec-design
status: current
last_reviewed: 2026-12-22
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../architecture/api-error-handling.md
---

# Design — teto de R$ 1 bilhão e códigos `422` de limite de valores

## 1. Fronteiras arquiteturais

- A constante de teto monetário e suas mensagens padrão residem em `src/shared/config/monetary.ts` (seguindo o mesmo padrão de `src/shared/config/pagination.ts`), sem importar nada de `src/features/*` ou `src/app/`.
- Os novos códigos `422` e a regra de no-retry de `AGGREGATE_AMOUNT_OUT_OF_RANGE` residem exclusivamente em `src/shared/errors/`.
- Os módulos `accounts`, `fiscal-notes` e `transactions` consomem apenas `@/shared/config/monetary` e `@/shared/errors`, mantendo a direção acíclica `app -> features -> shared`.
- `src/features/budgets/schemas/budget.schema.ts` não é alterado.

## 2. Constante compartilhada (`src/shared/config/monetary.ts`)

```ts
/**
 * Teto de valor monetário aceito pelo backend por lançamento, saldo inicial de conta,
 * importação de NFC-e e diferença (delta) de reajuste de saldo (R$ 1.000.000.000,00).
 */
export const MAX_MONETARY_AMOUNT_CENTS = 100_000_000_000

export const MAX_MONETARY_AMOUNT_ERROR_MESSAGE =
  'O valor máximo por lançamento é R$ 1.000.000.000,00.'

export const MAX_ACCOUNT_INITIAL_BALANCE_ERROR_MESSAGE =
  'O saldo inicial máximo é R$ 1.000.000.000,00.'
```

## 3. Catálogo, resolução e retry de erros (`src/shared/errors/`)

### 3.1 `apiErrorCodes.ts`
- No bloco global:
  - `aggregateAmountOutOfRange: 'AGGREGATE_AMOUNT_OUT_OF_RANGE'`
- No bloco de transações:
  - `accountAmountLimitExceeded: 'ACCOUNT_AMOUNT_LIMIT_EXCEEDED'`

### 3.2 `resolveApiError.ts`
Adicionar em `codeCopy`:
```ts
[API_ERROR_CODES.aggregateAmountOutOfRange]: {
  title: 'Não foi possível calcular os totais',
  description:
    'A soma dos valores excede o limite suportado para exibição. Reduza ou remova lançamentos de valor muito alto.',
  recovery: 'none',
},
[API_ERROR_CODES.accountAmountLimitExceeded]: {
  title: 'Limite de valores da conta atingido',
  description:
    'Esta alteração ultrapassa o volume máximo suportado para a conta. Informe um valor menor ou escolha outra conta.',
  recovery: 'correct-fields',
},
```
Com `recovery: 'none'`, `ApiErrorAlert` oculta automaticamente o botão `Tentar novamente` nas telas de resumo (`accounts.summary`, `transactions.list`, `budgets.overview` e Dashboard). Em `src/features/transactions/components/organisms/TransactionsStatePanels.tsx`, `TransactionsErrorState` também condiciona o botão externo `Tentar novamente` a `resolvedError.recovery === 'retry'`.

### 3.3 `queryRetry.ts`
Em `shouldRetryApiQuery`:
```ts
if (isApiErrorCode(error, API_ERROR_CODES.aggregateAmountOutOfRange)) {
  return false
}
```
Garante zero retentativas automáticas para `422 AGGREGATE_AMOUNT_OUT_OF_RANGE` tanto no `QueryProvider` quanto em todas as queries de features (`accounts`, `budgets`, `transactions`, etc.) que já delegam a `shouldRetryApiQuery`.

## 4. Schemas de `accounts` e `fiscal-notes`

### 4.1 `src/features/accounts/schemas/account.schema.ts`
Em `initialBalanceCentsSchema`:
- Substituir `.max(Number.MAX_SAFE_INTEGER, 'Informe um valor menor.')` por:
  `.max(MAX_MONETARY_AMOUNT_CENTS, MAX_ACCOUNT_INITIAL_BALANCE_ERROR_MESSAGE)`.
- Como `createInstitutionalAccountSchema`, `createCustomAccountSchema` e `accountFormSchema` reutilizam `initialBalanceCentsSchema`, todos passam a aplicar o teto de R$ 1 bilhão automaticamente.

### 4.2 `src/features/fiscal-notes/schemas/fiscalNoteImport.schema.ts`
Em `fiscalNoteImportSchema.amountCents`:
- Substituir `.max(Number.MAX_SAFE_INTEGER, 'Informe um valor menor.')` por:
  `.max(MAX_MONETARY_AMOUNT_CENTS, MAX_MONETARY_AMOUNT_ERROR_MESSAGE)`.

## 5. Schemas, utilitários e formulários de `transactions`

### 5.1 `src/features/transactions/schemas/transaction.schema.ts`
Para suportar tanto o teto de R$ 1 bilhão em valores novos/alterados quanto a edição/confirmação de registros legados com `amountCents > 100_000_000_000` sem alterar o valor:
- Manter `positiveSafeAmountCentsSchema` com `.int(...)`, `.positive(...)`, `.max(Number.MAX_SAFE_INTEGER, MAX_MONETARY_AMOUNT_ERROR_MESSAGE)`.
- Exportar `createTransactionFormSchema(originalAmountCents?: number)` e manter `export const transactionFormSchema = createTransactionFormSchema()`.
- Exportar `createTransactionConfirmSchema(originalAmountCents?: number)` e manter `export const transactionConfirmSchema = createTransactionConfirmSchema()`.
- No `.superRefine` de ambas as factories, validar o teto de `MAX_MONETARY_AMOUNT_CENTS` sempre que `values.amountCents !== undefined`:
  ```ts
  const isUnchangedLegacyAmount =
    originalAmountCents !== undefined &&
    values.amountCents === originalAmountCents

  if (
    values.amountCents !== undefined &&
    !isUnchangedLegacyAmount &&
    values.amountCents > MAX_MONETARY_AMOUNT_CENTS
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['amountCents'],
      message: MAX_MONETARY_AMOUNT_ERROR_MESSAGE,
    })
  }
  ```

### 5.2 `src/features/transactions/utils/transaction.utils.ts`
- `buildUpdateTransactionDto(values, original)` já é diff-only e omite `amountCents` quando `values.amountCents === original.amountCents`; manter e cobrir explicitamente em teste com lançamento legado acima de R$ 1 bilhão.
- `buildConfirmTransactionDto(values, original?)`:
  - Sem `original` (retrocompatibilidade): preserva o comportamento atual enviando `{ amountCents, date, accountId, ... }`.
  - Com `original`: monta payload diff-only incluindo apenas campos alterados (`amountCents`, `date`, `accountId`, e `destinationAccountId` em `TRANSFER`). Se nada mudou, retorna `{}` (confirmar sem patch, sem revalidar teto nem consultar volume no backend).

### 5.3 `TransactionFormSheet.tsx` e `TransactionConfirmSheet.tsx`
- Em `TransactionFormSheet.tsx`:
  - Derivar `originalAmountCents = state?.mode === 'edit' ? state.transaction.amountCents : undefined`, armazená-lo em `originalAmountCentsRef` (atualizado a cada render) e usar um resolver estável que delega a `zodResolver(createTransactionFormSchema(originalAmountCentsRef.current))`.
  - Assim, abrir o sheet para editar a descrição de um lançamento legado com `amountCents = 200_000_000_000` valida com sucesso e envia `PATCH /transactions/:id` com `{ description }` sem `amountCents`.
- Em `TransactionConfirmSheet.tsx`:
  - Usar `originalAmountCentsRef` com `createTransactionConfirmSchema(originalAmountCentsRef.current)` e passar `transaction` para `buildConfirmTransactionDto(values, transaction)`.

### 5.4 Reajuste de saldo (`balanceAdjustment.schema.ts`, `balanceAdjustment.utils.ts`, `BalanceAdjustmentPreview.tsx`)
- `balanceAdjustment.schema.ts`:
  - `targetBalanceCentsSchema`: mantém `Number.MIN_SAFE_INTEGER` .. `Number.MAX_SAFE_INTEGER` (o limite do saldo alvo é governado pelo delta em `computeTargetBalanceDelta`).
  - `positiveAdjustmentAmountCentsSchema`: altera `.max(...)` para `MAX_MONETARY_AMOUNT_CENTS` com `MAX_MONETARY_AMOUNT_ERROR_MESSAGE`.
- `balanceAdjustment.utils.ts`:
  - Adicionar `const MAX_ADJUSTMENT_DELTA_BIGINT = BigInt(MAX_MONETARY_AMOUNT_CENTS)`.
  - Em `computeTargetBalanceDelta`: retornar `{ kind: 'overflow' }` quando `absDelta > MAX_ADJUSTMENT_DELTA_BIGINT`.
  - Em `computeManualResultingBalance`: manter `absResulting > MAX_SAFE_BIGINT` (saldo resultante da conta continua podendo ir até `Number.MAX_SAFE_INTEGER`).
- `BalanceAdjustmentPreview.tsx`:
  - Quando `mode === 'target'` e `delta.kind === 'overflow'`, exibir:
    `"A diferença entre o saldo atual e o informado ultrapassa o limite de R$ 1.000.000.000,00 por ajuste."`
  - `BalanceAdjustmentSheet.tsx` já bloqueia o botão e o submit quando `targetDelta?.kind === 'overflow'`.

## 6. Estratégia de testes

- `src/shared/errors/resolveApiError.test.ts`: testa `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` (`recovery: 'correct-fields'`) e `AGGREGATE_AMOUNT_OUT_OF_RANGE` (`recovery: 'none'`), sem vazamento de código ou mensagem bruta do backend.
- `src/shared/errors/queryRetry.test.ts`: testa que `shouldRetryApiQuery` retorna `false` imediatamente (`failureCount = 0`) para `422 AGGREGATE_AMOUNT_OUT_OF_RANGE`.
- `src/features/accounts/schemas/account.schema.test.ts`: testa aceitação em `100_000_000_000` e rejeição em `100_000_000_001` com mensagem clara.
- `src/features/fiscal-notes/schemas/fiscalNoteImport.schema.test.ts`: testa aceitação em `100_000_000_000` e rejeição em `100_000_000_001` com mensagem clara.
- `src/features/transactions/utils/transactionTransfer.test.ts`: testa teto em `transactionFormSchema` e `transactionConfirmSchema`, `createTransactionFormSchema(legacyAmount)` aceitando valor legado inalterado e rejeitando alteração acima do teto, `buildUpdateTransactionDto` omitindo `amountCents` e `buildConfirmTransactionDto` com `original` omitindo campos inalterados.
- `src/features/transactions/utils/balanceAdjustment.utils.test.ts`: testa `computeTargetBalanceDelta` no limite exato (`100_000_000_000`), overflow em `100_000_000_001`, ajuste válido em conta com saldo alto (> R$ 1 bi) cujo delta <= R$ 1 bi, e `manualBalanceAdjustmentSchema` rejeitando acima de `100_000_000_000`.
- `src/features/transactions/components/organisms/TransactionFormSheet.test.tsx`:
  - Editar apenas a descrição de lançamento legado acima de R$ 1 bilhão envia `PATCH` sem `amountCents` e conclui com sucesso.
  - Resposta `422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED` exibe a copy específica no `ApiErrorAlert`, mantém o sheet aberto e preserva os dados digitados.
- `src/features/transactions/components/organisms/BalanceAdjustmentSheet.test.tsx`:
  - Delta acima de R$ 1 bilhão exibe prévia de limite excedido com o teto e mantém o botão desabilitado.
  - Resposta `422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED` exibe a copy específica e preserva o formulário preenchido.
- `src/features/transactions/components/organisms/TransactionsStatePanels.test.tsx` (e/ou `AccountsPage.test.tsx`):
  - `422 AGGREGATE_AMOUNT_OUT_OF_RANGE` renderiza a mensagem específica sem botão de retry e sem acionar logout.

## 7. Impacto documental

- `src/features/transactions/AGENTS.md` e `src/shared/AGENTS.md`
- `docs/architecture/api-error-handling.md` e `docs/README.md`
- `docs/transactions/concepts/transaction-model-and-types.md`, `docs/transactions/flows/balance-adjustment.md` e `docs/transactions/reference/api-and-contracts.md`
- `docs/accounts/concepts/balance-and-period-summary.md`
- `docs/fiscal-notes/reference/api-and-error-codes.md`
