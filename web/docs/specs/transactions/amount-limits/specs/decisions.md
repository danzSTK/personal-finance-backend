---
area: transactions
feature: amount-limits
type: spec-decisions
status: current
last_reviewed: 2026-12-22
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisões — teto de R$ 1 bilhão e códigos `422` de limite de valores

## DEC-001 — Constante monetária em `src/shared/config/monetary.ts`

Status: accepted

Problem:
O teto de R$ 1 bilhão (`100_000_000_000` centavos) precisa ser aplicado em três features distintas (`transactions`, `accounts` e `fiscal-notes`). Definir a constante dentro de `transactions` criaria acoplamento indevido de `accounts` e `fiscal-notes` em direção a `transactions`, violando `docs/architecture/module-boundaries.md`.

Decision:
Criar `src/shared/config/monetary.ts` (seguindo exatamente o precedente de `src/shared/config/pagination.ts` com `API_MAX_PAGE`) expondo `MAX_MONETARY_AMOUNT_CENTS` e as mensagens padrão de validação.

Consequences:
Fonte única de verdade sem dependências cruzadas entre features, mantendo estritamente `features -> shared`.

## DEC-002 — Factories de schema para permitir edição e confirmação de lançamentos legados sem alterar o valor

Status: accepted

Problem:
Embora `buildUpdateTransactionDto` já omita `amountCents` quando o valor não mudou, o `TransactionFormSheet` validava o formulário inteiro com um `transactionFormSchema` estático. Se o teto de R$ 1 bilhão fosse aplicado incondicionalmente no schema, o usuário não conseguiria editar a descrição ou a data de um lançamento antigo com `amountCents > 100_000_000_000` sem também reduzir o valor. O mesmo ocorreria ao confirmar uma pendência legada em `TransactionConfirmSheet`, que antes sempre enviava `amountCents`.

Decision:
Exportar `createTransactionFormSchema(originalAmountCents?: number)` e `createTransactionConfirmSchema(originalAmountCents?: number)` (mantendo `transactionFormSchema` e `transactionConfirmSchema` como exports padrão sem argumento), dispensando o teto de R$ 1 bilhão somente quando `values.amountCents === originalAmountCents` (mantendo a proteção de inteiro seguro positivo), e estender `buildConfirmTransactionDto(values, original?)` para emitir apenas campos alterados quando `original` é fornecido.

Consequences:
Lançamentos legados acima de R$ 1 bilhão podem ter outros campos editados ou serem efetivados sem erro `400`, enquanto qualquer valor novo ou modificado acima de R$ 1 bilhão continua barrado no cliente antes de chamar a API.

## DEC-003 — `AGGREGATE_AMOUNT_OUT_OF_RANGE` sem retry automático nem botão "Tentar novamente"

Status: accepted

Problem:
O erro `422 AGGREGATE_AMOUNT_OUT_OF_RANGE` ocorre quando a soma agregada entre contas excede `Number.MAX_SAFE_INTEGER`. Diferentemente de `500` ou `503`, repetir a mesma requisição automaticamente não resolve o problema — apenas o usuário reduzindo ou removendo lançamentos altera o resultado.

Decision:
Retornar `false` imediatamente para `AGGREGATE_AMOUNT_OUT_OF_RANGE` em `shouldRetryApiQuery` (`src/shared/errors/queryRetry.ts`) e configurar `recovery: 'none'` em `resolveApiError.ts` para que `ApiErrorAlert` não exiba botão de retry inútil.

Consequences:
Evita tráfego redundante do TanStack Query e orienta claramente o usuário sobre a causa e a ação real necessária, sem confundir com falha de rede ou encerramento de sessão.

## DEC-004 — `targetBalanceCents` mantém faixa de inteiro seguro; apenas o delta respeita o teto de R$ 1 bilhão

Status: accepted

Problem:
Uma conta existente pode ter saldo atual acima de R$ 1 bilhão (ex.: R$ 1,5 bilhão) e precisar de um pequeno reajuste (ex.: para R$ 1,6 bilhão, delta de R$ 100 milhões). Restringir o campo `targetBalanceCents` em si a R$ 1 bilhão impediria reajustar contas de saldo alto, divergindo do backend (`TRANSACTION_TARGET_BALANCE_CENTS_MIN/MAX` permanece `Number.MIN/MAX_SAFE_INTEGER` enquanto o delta usa `TRANSACTION_AMOUNT_CENTS_MAX`).

Decision:
Manter `targetBalanceCentsSchema` em `[Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]` e aplicar `MAX_MONETARY_AMOUNT_CENTS` no cálculo de `absDelta` em `computeTargetBalanceDelta` (`balanceAdjustment.utils.ts`) e na mensagem de overflow em `BalanceAdjustmentPreview.tsx`.

Consequences:
Comportamento 100% espelhado no contrato do backend: contas de saldo alto continuam reajustáveis dentro do teto de R$ 1 bilhão por ajuste, e deltas acima do teto são barrados antes do envio com feedback imediato na prévia.
