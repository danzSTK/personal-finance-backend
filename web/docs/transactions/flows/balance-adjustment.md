---
area: transactions
type: flow
status: current
last_reviewed: 2026-12-22
related:
  - ../README.md
  - ../concepts/transaction-model-and-types.md
  - ../reference/api-and-contracts.md
  - ../../accounts/flows/account-detail-and-summary.md
  - ../../architecture/module-boundaries.md
  - ../../architecture/api-error-handling.md
  - ../../specs/transactions/amount-limits/specs/requirements.md
---

# Reajuste de Saldo (Saldo Alvo e Ajuste Manual)

Permite corrigir o saldo atual de uma conta ativa registrando um lançamento técnico do tipo `ADJUSTMENT`, tanto informando o saldo real desejado (`target`) quanto informando diretamente valor e direção (`manual`).

## Atores, Pré-condições e Pontos de Entrada

- **Ator:** usuário autenticado.
- **Pré-condições:** pelo menos uma conta ativa (`isArchived === false`). Contas arquivadas não podem ser reajustadas.
- **Rotas frontend:** `/accounts` e `/transactions` (`?view=ADJUSTMENT` e `?create=ADJUSTMENT`).
- **Pontos de entrada:**
  - Em `/accounts`: item `Reajustar saldo` no `AccountActionsMenu` ou botão `Reajustar saldo` dentro do `AccountDetailsPanel` (fecha o painel de detalhes antes de abrir o sheet para evitar conflito de foco).
  - Em `/transactions`: `TransactionCreateButton` (`Novo ajuste`) na visão `ADJUSTMENT` ou deep link `/transactions?create=ADJUSTMENT` (pré-seleciona `filters.accountId` se houver filtro de conta ativo).

## Fluxo Principal e Alternativos

```mermaid
flowchart TD
  Start[Abertura do BalanceAdjustmentSheet] --> CheckAccount{Veio de AccountCard?}
  CheckAccount -->|Sim| LockedAccount[Conta pré-selecionada somente leitura]
  CheckAccount -->|Não| SelectAccount[Seletor de contas ativas]
  LockedAccount --> ModeTabs[Abas: Informar novo saldo / Informar valor do ajuste]
  SelectAccount --> ModeTabs
  ModeTabs -->|Modo principal: target| TargetForm[CurrencyInput allowNegative com botão inline +/− + Motivo opcional]
  TargetForm --> PreviewDelta[BalanceAdjustmentPreview: calcula delta com BigInt]
  PreviewDelta -->|delta === 0 ou abs(delta) > R$ 1 bi| BlockSubmit[Desabilita envio com aviso]
  PreviewDelta -->|0 < abs(delta) <= R$ 1 bi| SubmitTarget["POST /transactions/balance-adjustments (date local automática)"]
  ModeTabs -->|Modo alternativo: manual| ManualForm[Direção + Valor > 0 até R$ 1 bi + Situação + Motivo obrigatório]
  ManualForm --> PreviewResult[BalanceAdjustmentPreview: saldo resultante]
  PreviewResult --> SubmitManual["POST /transactions com type=ADJUSTMENT (date local automática)"]
  SubmitTarget -->|201 Created| Refresh[Invalida transactions e accounts + toast + fecha sheet]
  SubmitManual -->|201 Created| Refresh
  SubmitTarget -->|409 BALANCE_ADJUSTMENT_NO_DIFFERENCE| SyncAccounts[ApiErrorAlert + invalida accounts para sincronizar saldo]
  SubmitTarget -->|422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED| KeepForm[ApiErrorAlert inline preservando formulário]
  SubmitManual -->|422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED| KeepForm
```

1. **Modo Principal — Informar novo saldo (`target`):**
   - Abre selecionado por padrão.
   - Exibe o **Saldo atual** (efetivado) da conta.
   - Aceita `targetBalanceCents` negativo, zero (`0`) ou positivo até `Number.MIN_SAFE_INTEGER`..`Number.MAX_SAFE_INTEGER` em um único campo `CurrencyInput` (`allowNegative`) com botão inline compacto `+/−` integrado à extremidade direita (devolvendo foco ao input ao alternar), além de suporte às teclas `-` e `+`. Assim, contas cujo saldo atual já supera R$ 1 bilhão continuam reajustáveis desde que a diferença fique dentro do teto por ajuste.
   - Calcula `delta = BigInt(targetBalanceCents) - BigInt(currentCents)` em tempo real no `BalanceAdjustmentPreview` (`computeTargetBalanceDelta`). Bloqueia envio se `delta === 0` ou `|delta| > MAX_MONETARY_AMOUNT_CENTS` (`100_000_000_000` centavos — R$ 1 bilhão), exibindo aviso de limite na prévia (`"A diferença entre o saldo atual e o informado ultrapassa o limite de R$ 1.000.000.000,00 por ajuste."`).
   - Não exibe seletor de data na UI; envia `POST /transactions/balance-adjustments` preenchendo automaticamente `date` com a data civil local atual (`getTodayDateOnly()`, formato `YYYY-MM-DD`) junto de `{ accountId, targetBalanceCents, description }`, normalizando descrição em branco para `null`.
2. **Modo Alternativo — Informar valor do ajuste (`manual`):**
   - Ao alternar entre abas, preserva apenas `accountId` e `description`, limpando erros anteriores de mutação.
   - Exige `direction` (`INCREASE` / `DECREASE`), `amountCents > 0` com teto de **R$ 1 bilhão** (`MAX_MONETARY_AMOUNT_CENTS = 100_000_000_000`), `status` (`EFFECTIVE` por padrão ou `PENDING`) e `description` obrigatória (1 a 500 caracteres). O saldo resultante estimado (`computeManualResultingBalance`) continua suportando até `Number.MAX_SAFE_INTEGER` (em módulo).
   - Não exibe seletor de data na UI; envia `POST /transactions` com `{ accountId, type: 'ADJUSTMENT', status, amountCents, direction, date, description }`, preenchendo automaticamente `date` com a data civil local atual (`getTodayDateOnly()`, formato `YYYY-MM-DD`), sem `categoryId` nem `destinationAccountId`.
3. **Consulta, Edição, Confirmação e Exclusão em `/transactions?view=ADJUSTMENT`:**
   - Lista transações `ADJUSTMENT` sem `categoryId`, exibe KPIs dedicados (`Ajustes pendentes`, `Ajustes efetivados`, `Total ajustado`), mostra sinal `+`/`−`, cor semântica (`state-income`/`state-expense`) e rótulo `Acréscimo`/`Redução`.
   - `TransactionDetailsSheet` exibe o campo `Direção`, oculta comprovantes e permite `Editar`, `Excluir` e `Confirmar ajuste` (se `PENDING`).
   - `TransactionFormSheet` permite editar valor, direção, data, conta e motivo obrigatório (até 500 caracteres) via `PATCH /transactions/:id` diff-only.

## Estados de Interface e Recuperação

| Estado | Comportamento observado | Recuperação / Próximo passo |
| --- | --- | --- |
| Sem contas ativas | Alerta informativo no topo do sheet e botão de envio desabilitado | Criar ou restaurar uma conta em `/accounts` |
| Sem diferença (`delta === 0`) | Card de prévia (`state-warning`) avisa que o saldo já é igual; botão desabilitado | Informar outro valor |
| Delta acima de R$ 1 bilhão (`delta.kind === 'overflow'`) | Card de prévia informa que a diferença ultrapassa `R$ 1.000.000.000,00` por ajuste; botão de envio desabilitado | Informar um saldo alvo mais próximo do saldo atual |
| Pending | Botão primário desabilitado (`Aplicando reajuste...` / `Registrando ajuste...`) preservando campos | Aguarda conclusão |
| Success | Fecha sheet, exibe toast (`Saldo reajustado` ou `Ajuste registrado`) e invalida `['transactions']` e `['accounts']` | Saldos e listas atualizados |
| Limite de volume da conta (`422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED`) | Sheet permanece aberto preservando integralmente os dados preenchidos; `ApiErrorAlert` inline exibe copy específica (`recovery: 'correct-fields'`) | Informar um valor menor ou escolher outra conta |
| Erro (`409`, `400`, rede, `500`) | Sheet permanece aberto preservando dados; `applyApiFieldErrors` + `ApiErrorAlert` no contexto `transactions.balance-adjustment`; no `409 BALANCE_ADJUSTMENT_NO_DIFFERENCE`, invalida `['accounts']` | Corrigir campo, revisar saldo atualizado ou tentar novamente |

## Segurança e Privacidade

- Nunca envia `userId` no payload; a sessão utiliza cookie `HttpOnly`.
- Datas civis (`date`) seguem estritamente `DateOnly` (`YYYY-MM-DD`) sem `toISOString()`.
- Valores monetários são sempre inteiros seguros em centavos; cálculos de prévia usam `BigInt` para prevenir overflow.
- Mensagens de erro nunca expõem `message` bruto ou códigos internos do backend.

## Consumo de Backend

| Operação | Autenticação | Contrato relevante | Efeito / Cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `POST /transactions/balance-adjustments` | Cookie HttpOnly | `{ accountId, targetBalanceCents, date, description? }` (`targetBalanceCents` em inteiro seguro; delta até `100_000_000_000`) | Invalida `['transactions']` e `['accounts']` (`exact: false`) | `BALANCE_ADJUSTMENT_NO_DIFFERENCE`, `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` (`422`, inline preservando formulário), `VALIDATION_ERROR`, `INVALID_TRANSACTION`, `TRANSACTION_ACCOUNT_UNAVAILABLE`, `TRANSACTION_CATEGORY_UNAVAILABLE` | `personal-finance-backend:docs/integrations/transactions/create-balance-adjustment.md` |
| `POST /transactions` | Cookie HttpOnly | `type: 'ADJUSTMENT'`, `direction`, `0 < amountCents <= 100_000_000_000`, `status`, `date`, `description` | Invalida `['transactions']` e `['accounts']` (`exact: false`) | `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` (`422`, inline preservando formulário), `VALIDATION_ERROR`, `INVALID_TRANSACTION`, `TRANSACTION_ACCOUNT_UNAVAILABLE`, `TRANSACTION_CATEGORY_UNAVAILABLE` | `personal-finance-backend:docs/integrations/transactions/create-transaction.md` |
| `GET /transactions` | Cookie HttpOnly | `type=ADJUSTMENT`, sem `categoryId` | `['transactions', 'list', params]` | `ApiErrorAlert` (`transactions.list`) com retry (sem retry em `422 AGGREGATE_AMOUNT_OUT_OF_RANGE`) | `personal-finance-backend:docs/integrations/transactions/list-transactions.md` |
| `PATCH /transactions/:id` | Cookie HttpOnly | Diff-only incluindo `direction` e `description` obrigatória | Invalida `['transactions']` e `['accounts']` (`exact: false`) | `applyApiFieldErrors` + `ApiErrorAlert` (`transactions.update`), incluindo `422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED` | `personal-finance-backend:docs/integrations/transactions/update-transaction.md` |
| `PATCH /transactions/:id/confirm` | Cookie HttpOnly | Diff-only; efetiva ajuste `PENDING` | Invalida `['transactions']` e `['accounts']` (`exact: false`) | `ApiErrorAlert` (`transactions.confirm`), incluindo `422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED` | `personal-finance-backend:docs/integrations/transactions/confirm-transaction.md` |
| `DELETE /transactions/:id` | Cookie HttpOnly | Exclui ajuste | Invalida `['transactions']` e `['accounts']` (`exact: false`) | `ApiErrorAlert` (`transactions.delete`) | `personal-finance-backend:docs/integrations/transactions/delete-transaction.md` |
