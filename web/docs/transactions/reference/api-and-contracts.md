---
area: transactions
type: reference
status: current
last_reviewed: 2026-12-24
related:
  - ../README.md
  - ../concepts/transaction-model-and-types.md
  - ../concepts/transaction-attachments-model.md
  - ../flows/list-filter-and-kpis.md
  - ../flows/create-edit-and-transfer.md
  - ../flows/balance-adjustment.md
  - ../flows/confirm-and-delete-transaction.md
  - ../flows/manage-attachments.md
  - ../../categories/README.md
  - ../../fiscal-notes/reference/api-and-error-codes.md
  - ../../architecture/api-error-handling.md
  - ../../architecture/module-boundaries.md
  - ../../specs/transactions/amount-limits/specs/requirements.md
---

# Referência de API, Contratos, Erros e Gaps — `transactions`

Fonte de verdade dos endpoints consumidos, chaves de cache, parâmetros de URL, códigos de erro e divergências conhecidas em `src/features/transactions/`.

## Rotas Frontend

| Rota | Página | Query Params Suportados (`transactionUrl.utils.ts`) |
| --- | --- | --- |
| `/transactions` | `TransactionsPage` | `view` (`ALL` \| `INCOME` \| `EXPENSE` \| `TRANSFER` \| `ADJUSTMENT`), `status` (`PENDING` \| `EFFECTIVE`), `accountId`, `categoryId`, `includeSubcategories` (`false` apenas quando `categoryId` está ativo; omitido quando `true` ou sem `categoryId` / visões técnicas), `q` (busca por descrição, aparada e limitada a `120` caracteres; enviada como `search`), `period` (`YYYY-MM`), `dateFrom` (`YYYY-MM-DD`), `dateTo` (`YYYY-MM-DD`), `page` (`1..10000`, `API_MAX_PAGE` em `src/shared/config/pagination.ts`; acima disso cai em `1`), `limit`, `create` (`INCOME` \| `EXPENSE` \| `TRANSFER` \| `ADJUSTMENT` \| `FISCAL_NOTE`), `openTransaction` (ID seguro para abrir `TransactionDetailsSheet` via `GET /transactions/:id` e sincronizar `period`/`dateFrom`/`dateTo`) |

## Endpoints Próprios Consumidos (`src/features/transactions/api/`)

Referência do contrato backend: `../docs/transactions/reference/` e `../docs/integrations/errors.md`.

| Método | Endpoint | Função / Hook | Cache / Invalidação |
| --- | --- | --- | --- |
| `GET` | `/transactions` | `getTransactions` / `useTransactions` (aceita `includeSubcategories?: boolean` e `search?: string` em `ListTransactionsParams`; `search` em branco é omitido; a opção `keepPreviousOnSearch` mantém a resposta anterior somente quando apenas `search` (e `page`) mudou), `usePendingTransactionRange` | Query key `TRANSACTION_QUERY_KEYS.list(params)` (`['transactions', 'list', params]`) |
| `GET` | `/transactions/:id` | `getTransactionById` / `useTransaction` *(hook sem consumidor na UI; `getTransactionById` é usado em `TransactionsPage` para recuperar despesa duplicada de NFC-e e atender ao deep-link `?openTransaction=<id>`)* | Query key `TRANSACTION_QUERY_KEYS.detail(id)` (`['transactions', 'detail', id]`) |
| `POST` | `/transactions` | `createTransaction` / `useCreateTransaction` (`0 < amountCents <= 100_000_000_000`) | Invalida `TRANSACTION_QUERY_KEYS.transactions` e `ACCOUNT_QUERY_KEYS.accounts` |
| `POST` | `/transactions/balance-adjustments` | `useCreateBalanceAdjustment` (`targetBalanceCents` em inteiro seguro; delta em módulo `<= 100_000_000_000`) | Invalida `TRANSACTION_QUERY_KEYS.transactions` e `ACCOUNT_QUERY_KEYS.accounts` |
| `PATCH` | `/transactions/:id` | `updateTransaction` / `useUpdateTransaction` (payload **diff-only** via `buildUpdateTransactionDto`, omitindo `amountCents` quando inalterado — inclusive em registros legados `> R$ 1 bilhão`; nunca envia `type`, que o backend rejeita com `400 VALIDATION_ERROR`) | Invalida `TRANSACTION_QUERY_KEYS.transactions` e `ACCOUNT_QUERY_KEYS.accounts` |
| `PATCH` | `/transactions/:id/confirm` | `confirmTransaction` / `useConfirmTransaction` (payload **diff-only** via `buildConfirmTransactionDto(values, original)`, enviando apenas campos alterados ou `{}` quando nada mudou; sem `type`) | Invalida `TRANSACTION_QUERY_KEYS.all` e `ACCOUNT_QUERY_KEYS.all` |
| `DELETE` | `/transactions/:id` | `deleteTransaction` / `useDeleteTransaction` | Remove `FISCAL_NOTES_QUERY_KEYS.byTransaction(id)` e invalida `FISCAL_NOTES_QUERY_KEYS.lists()`, `FISCAL_NOTES_QUERY_KEYS.details()`, `TRANSACTION_QUERY_KEYS.transactions` e `ACCOUNT_QUERY_KEYS.accounts` |
| `GET` | `/transactions/:id/attachments` | `getTransactionAttachments` / `useTransactionAttachments` | Query key `TRANSACTION_QUERY_KEYS.attachments(id)` (`['transactions', 'attachments', id]`), `staleTime: 240_000` (4 min) |
| `POST` | `/transactions/:id/attachments` | `uploadTransactionAttachment` / `useUploadTransactionAttachment` | `multipart/form-data`; invalida `attachments(id)` e `TRANSACTION_QUERY_KEYS.all` |
| `PATCH` | `/transactions/:id/attachments/positions` | `reorderTransactionAttachments` / `useReorderTransactionAttachments` | Update otimista + rollback em `onError`; invalida `attachments(id)` em `onSettled` |
| `DELETE` | `/transactions/:id/attachments/:attachmentId` | `deleteTransactionAttachment` / `useDeleteTransactionAttachment` | Invalida `attachments(id)` e `TRANSACTION_QUERY_KEYS.all` |

## Endpoints Cross-Feature Consumidos por `TransactionsPage`

- `GET /accounts` (`useAccounts` de `accounts`) — seleção de conta origem/destino e filtros.
- `GET /accounts/summary` (`useAccountSummary` de `accounts`) — resumo patrimonial auxiliar no contexto da tela.
- `GET /categories` (`useCategories` consumido exclusivamente via barrel público `@/features/categories`, 2 consultas em árvore para `INCOME` e `EXPENSE` com `limit: 100` e `includeArchived: true`) — alimenta lookup hierárquico completo (`buildCategoryLookup`, incluindo subcategorias arquivadas para exibição `Pai › Subcategoria` com herança visual) e árvores ativas (`filterActiveCategoryTree`) para `CategoryCombobox` em formulários, filtros e importação de NFC-e.
- `POST /fiscal-notes/preview`, `POST /fiscal-notes/import`, `POST /transactions/:id/fiscal-note`, `GET /transactions/:id/fiscal-note`, `DELETE /transactions/:id/fiscal-note` — consumidos via `@/features/fiscal-notes` (`FiscalNoteReaderSheet`, `FiscalNoteUnlinkDialog`, `useTransactionFiscalNote`; referência completa em [`fiscal-notes`](../../fiscal-notes/reference/api-and-error-codes.md)).

## Schemas de Validação Local (`src/features/transactions/schemas/`)

- **`createTransactionFormSchema(originalAmountCents?)` / `transactionFormSchema` (`transaction.schema.ts`):** valida `type`, `description` (até 500 caracteres; obrigatória quando `ADJUSTMENT`), `amountCents` (`> 0` e `<= MAX_MONETARY_AMOUNT_CENTS = 100_000_000_000` — R$ 1 bilhão — exceto quando `amountCents === originalAmountCents` em edição de registro legado sem alteração de valor, ainda limitado a `Number.MAX_SAFE_INTEGER`), `date` (`DateOnly` `YYYY-MM-DD`), `status`, `accountId`, `destinationAccountId` (obrigatório e diferente de `accountId` quando `TRANSFER`), `categoryId` (obrigatório quando `INCOME` ou `EXPENSE`), `direction` (obrigatória quando `ADJUSTMENT`).
- **`createTransactionConfirmSchema(originalAmountCents?)` / `transactionConfirmSchema` (`transaction.schema.ts`):** valida `amountCents` (mesma regra de teto de R$ 1 bilhão e preservação de valor legado inalterado), `date` (`DateOnly` `YYYY-MM-DD`), `accountId` e `destinationAccountId` na efetivação de lançamentos `PENDING`.
- **`targetBalanceAdjustmentSchema` (`balanceAdjustment.schema.ts`):** valida `accountId`, `targetBalanceCents` (inteiro seguro negativo, `0` ou positivo em `Number.MIN_SAFE_INTEGER`..`Number.MAX_SAFE_INTEGER`) e `description` opcional até 500 caracteres (`date` é preenchido automaticamente no submit via `getTodayDateOnly()`). O delta `|targetBalanceCents - currentCents|` é validado em `computeTargetBalanceDelta` contra `MAX_MONETARY_AMOUNT_CENTS` (`100_000_000_000`).
- **`manualBalanceAdjustmentSchema` (`balanceAdjustment.schema.ts`):** valida `accountId`, `direction` (`INCREASE` \| `DECREASE`), `amountCents` (`> 0` e `<= MAX_MONETARY_AMOUNT_CENTS = 100_000_000_000`), `status` (`PENDING` \| `EFFECTIVE`), `date` (`DateOnly`) e `description` obrigatória (1 a 500 caracteres).

## Códigos de Erro do Domínio (`src/shared/errors/apiErrorCodes.ts`)

### Transações e Reajuste de Saldo (12 códigos) + Agregação Global
| Código | Significado / Tratamento Esperado |
| --- | --- |
| `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` | `422` (`details: null`) em criação, edição, confirmação ou reajuste: o volume acumulado da conta ultrapassaria `Number.MAX_SAFE_INTEGER`. Exibido inline via `ApiErrorAlert` (`recovery: 'correct-fields'`), mantendo o formulário aberto e preservando os valores digitados. |
| `AGGREGATE_AMOUNT_OUT_OF_RANGE` | `422` global (`details: null`) em `GET /transactions`: soma agregada entre contas excede a faixa segura. Exibido via `ApiErrorAlert` com `recovery: 'none'` (sem botão *"Tentar novamente"*), sem logout e com `shouldRetryApiQuery` retornando `false` imediatamente. |
| `BALANCE_ADJUSTMENT_NO_DIFFERENCE` | `409` no contexto `transactions.balance-adjustment`: informa que o saldo atual já corresponde ao informado e invalida `ACCOUNT_QUERY_KEYS.accounts` para sincronizar a UI. |
| `INVALID_TRANSACTION` | Dados inválidos no lançamento; exibido inline no formulário ou via `ApiErrorAlert`. |
| `TRANSACTION_ACCOUNT_UNAVAILABLE` | Conta arquivada, inexistente ou inacessível para o lançamento. |
| `TRANSACTION_ALREADY_EFFECTIVE` | Tentativa de confirmar transação que já está `EFFECTIVE`. |
| `TRANSACTION_CANNOT_DELETE_TRANSFER` | Tentativa de excluir lançamento do tipo `TRANSFER` (também prevenido na UI por [`DEC-TRX-005`](../decisions/transfer-cannot-be-deleted.md)). |
| `TRANSACTION_CATEGORY_INCOMPATIBLE` | Categoria cujo tipo (`INCOME`/`EXPENSE`) não corresponde ao tipo da transação. |
| `TRANSACTION_CATEGORY_UNAVAILABLE` | Categoria arquivada/inexistente; no contexto `transactions.balance-adjustment`, exibe copy específica sobre configuração técnica de ajuste indisponível. |
| `TRANSACTION_INVALID_STATE_TRANSITION` | Transição de status inválida para a operação solicitada. |
| `TRANSACTION_NOT_FOUND` | Transação não encontrada ou já removida. |
| `TRANSACTION_TYPE_DOES_NOT_SUPPORT_FISCAL_NOTE` | Apenas no vínculo de NFC-e (`fiscal-notes`): só despesas aceitam nota. A UI não o aciona em `transactions.update`/`transactions.confirm`, pois o `type` não é mais enviado. |
| `TRANSACTION_UPDATE_EMPTY` | Payload `PATCH` enviado sem campos alterados (prevenido na UI por envio diff-only). |

### Anexos (7 códigos)
| Código | Significado / Tratamento Esperado |
| --- | --- |
| `TRANSACTION_TYPE_DOES_NOT_SUPPORT_ATTACHMENTS` | Tipo de transação (`TRANSFER` ou `ADJUSTMENT`) não suporta anexos. |
| `TRANSACTION_ATTACHMENT_LIMIT_EXCEEDED` | Limite máximo de 3 anexos por transação atingido. |
| `ATTACHMENT_FILE_TOO_LARGE` | Arquivo excede o limite de `5 MiB`. |
| `UNSUPPORTED_ATTACHMENT_FILE` | MIME/formato fora de `image/jpeg`, `image/png` ou `image/webp`. |
| `ATTACHMENT_DIMENSIONS_EXCEEDED` | Dimensões da imagem acima do limite aceito pelo backend. |
| `INVALID_ATTACHMENT_POSITION` | Vetor de posições inválido em `PATCH /transactions/:id/attachments/positions`. |
| `TRANSACTION_ATTACHMENT_NOT_FOUND` | Anexo não encontrado para reordenação ou remoção. |

## Gaps e Divergências Observados no Código Atual

Registrados explicitamente para evitar documentar comportamento inexistente e guiar correções futuras:

1. **Busca de anexos sem curto-circuito por `attachmentsCount`:** `TransactionAttachmentsGallery` habilita `useTransactionAttachments` com `enabled: isEligible`, disparando `GET /transactions/:id/attachments` mesmo quando `attachmentsCount === 0` em modo detalhes.
2. **Erro silencioso na listagem de anexos:** `TransactionAttachmentsGallery` ainda não renderiza `ApiErrorAlert` inline caso `useTransactionAttachments` falhe.
3. **Exclusão de anexo sem confirmação:** a ação **Excluir** no menu `...` de `TransactionAttachmentThumbnail` dispara `DELETE` imediatamente, sem modal de confirmação.
4. **Dupla superfície de erro na exclusão de transação:** `useDeleteTransaction` dispara `showApiErrorToast` em `onError` enquanto `TransactionDeleteDialog` também renderiza `ApiErrorAlert` (pode duplicar feedback visual no erro).
5. **Símbolo/prop ociosos:** `useTransaction(id)` está implementado em `api/queries.ts` sem uso ativo na UI (`getTransactionById` já atende a recuperação de despesa duplicada de NFC-e); `TransactionsPage` repassa `isMutating = false` fixo para `TransactionsTable`.
6. **Cobertura parcial do barrel `index.ts`:** `src/features/transactions/index.ts` expõe `BalanceAdjustmentSheet`, `BalanceAdjustmentSheetState`, `BalanceAdjustmentMode` (para `AccountsPage`), `TransactionAccountSelect`, `TransactionCategorySelect`, `TransactionStagedAttachmentsField`, `StagedTransactionAttachment`, `uploadTransactionAttachments`, `TRANSACTION_QUERY_KEYS` e `ATTACHMENT_MAX_FILES` (para `FiscalNotesRoutePage`), mas consumidores legados ainda importam `queries` e `transactionUrl.utils` por caminhos internos (`DT-03` em [module-boundaries.md](../../architecture/module-boundaries.md)).
