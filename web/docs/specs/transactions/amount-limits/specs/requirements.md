---
area: transactions
feature: amount-limits
type: spec-requirements
status: current
last_reviewed: 2026-12-22
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/api-error-handling.md
  - ../../../../transactions/concepts/transaction-model-and-types.md
  - ../../../../transactions/flows/balance-adjustment.md
  - ../../../../accounts/concepts/balance-and-period-summary.md
  - ../../../../fiscal-notes/reference/api-and-error-codes.md
---

# Requisitos — teto de R$ 1 bilhão e códigos `422` de limite de valores

Issue frontend: [danzSTK/personal-finance-frontend#21](https://github.com/danzSTK/personal-finance-frontend/issues/21).
Issue backend relacionada: [danzSTK/personal-finance-backend#188](https://github.com/danzSTK/personal-finance-backend/issues/188).
Contrato backend consumido: `personal-finance-backend:docs/specs/transactions/amount-limits/` e `personal-finance-backend:docs/integrations/errors.md`.

## Objetivo e contexto

O backend passou a impor o teto de **R$ 1 bilhão** (`100_000_000_000` centavos) por lançamento, saldo inicial de conta, importação de NFC-e e diferença (delta) de reajuste de saldo, além de limitar o volume total acumulado por conta em `Number.MAX_SAFE_INTEGER` para impedir estouro de inteiro seguro nas listagens e agregados.

Quando uma operação ou leitura agregada ultrapassa esses limites, o backend responde com dois novos códigos `422` (`details: null`):
- `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` — a escrita levaria `saldo inicial + soma dos lançamentos` da conta (origem ou destino) acima do volume máximo suportado; nada é salvo.
- `AGGREGATE_AMOUNT_OUT_OF_RANGE` — uma soma agregada entre contas (resumo de contas, resumo da listagem de transações ou visão de orçamentos) excede a faixa segura; não é falha transitória nem de sessão.

## Escopo

1. **Teto de R$ 1 bilhão (`100_000_000_000` centavos) nos formulários e utilitários:**
   - Criação, edição e confirmação de transações (`transaction.schema.ts`).
   - Saldo inicial na criação de contas (`account.schema.ts` — institucional, customizada e unificado).
   - Importação de NFC-e (`fiscalNoteImport.schema.ts`).
   - Ajuste manual de saldo (`balanceAdjustment.schema.ts`) e cálculo de delta no reajuste por saldo alvo (`balanceAdjustment.utils.ts` + `BalanceAdjustmentPreview.tsx`).
2. **Novos códigos `422` no catálogo central de erros (`src/shared/errors/`):**
   - Registrar `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` e `AGGREGATE_AMOUNT_OUT_OF_RANGE` em `API_ERROR_CODES`.
   - Definir copy acionável em português em `resolveApiError.ts` sem expor detalhes técnicos, códigos brutos ou mensagens internas do backend.
   - Evitar retry automático inútil em queries que retornem `422 AGGREGATE_AMOUNT_OUT_OF_RANGE` (`queryRetry.ts`).
3. **Compatibilidade com lançamentos legados acima de R$ 1 bilhão:**
   - Na edição (`TransactionFormSheet`) e confirmação (`TransactionConfirmSheet`) de lançamentos antigos gravados acima de R$ 1 bilhão, permitir salvar/efetivar alterações em outros campos (ex.: descrição, data, categoria) quando o usuário **não alterou** `amountCents`, omitindo `amountCents` no payload `PATCH`.
   - Se o usuário alterar `amountCents` para um novo valor acima de R$ 1 bilhão, bloquear no formulário com a mensagem de limite máximo.
4. **Testes automatizados e documentação viva:**
   - Testes unitários e de integração cobrindo todos os critérios de aceite.
   - Sincronização de `src/features/transactions/AGENTS.md`, `src/shared/AGENTS.md` e documentação viva afetada.

## Fora de escopo

- **Orçamentos (`budget.schema.ts`):** o teto do limite de orçamento (`limitCents`) **não** muda nesta entrega.
- Alterar o comportamento interno do `CurrencyInput` (que continua operando em inteiros seguros para suportar digitação de `targetBalanceCents` maiores que R$ 1 bilhão quando a diferença para o saldo atual está dentro do teto).
- Alterar o intervalo aceito para `targetBalanceCents` em `balanceAdjustment.schema.ts` (`Number.MIN_SAFE_INTEGER` .. `Number.MAX_SAFE_INTEGER`): apenas o **delta** `|targetBalanceCents - currentCents|` passa a ter teto de R$ 1 bilhão.

## Requisitos funcionais e UX

### RF-01 — Constante compartilhada de teto monetário
- Definir uma constante única `MAX_MONETARY_AMOUNT_CENTS = 100_000_000_000` (R$ 1.000.000.000,00) em `src/shared/config/monetary.ts` consumida por `transactions`, `accounts` e `fiscal-notes`.
- Mensagens claras em português:
  - Transações, NFC-e e ajuste manual: `"O valor máximo por lançamento é R$ 1.000.000.000,00."`
  - Saldo inicial de conta: `"O saldo inicial máximo é R$ 1.000.000.000,00."`
  - Prévia de overflow de delta no reajuste por saldo alvo: `"A diferença entre o saldo atual e o informado ultrapassa o limite de R$ 1.000.000.000,00 por ajuste."`

### RF-02 — Validação client-side antes do envio
- Formulários de criação/edição/confirmação de transação, criação de conta, importação de NFC-e e ajuste de saldo (modo manual e modo saldo alvo) devem bloquear valores/deltas acima de `100_000_000_000` centavos antes de enviar requisição à API.
- Valores exatamente iguais a `100_000_000_000` centavos devem ser aceitos.
- No modo saldo alvo (`BalanceAdjustmentSheet`), uma conta com saldo atual alto (ex.: R$ 1,5 bilhão) ainda pode ser reajustada para R$ 1,6 bilhão (delta de R$ 100 milhões `<= R$ 1 bilhão`), mas será bloqueada se `|targetBalanceCents - currentCents| > 100_000_000_000`.

### RF-03 — Tratamento de `422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED`
- Mapear em `resolveApiError.ts`:
  - `title`: `"Limite de valores da conta atingido"`
  - `description`: `"Esta alteração ultrapassa o volume máximo suportado para a conta. Informe um valor menor ou escolha outra conta."`
  - `recovery`: `'correct-fields'`
- Nos formulários de transação, confirmação, reajuste e importação de NFC-e, o erro deve aparecer inline via `ApiErrorAlert`, preservando integralmente os campos preenchidos pelo usuário (sem fechar o sheet e sem descartar valores digitados).

### RF-04 — Tratamento de `422 AGGREGATE_AMOUNT_OUT_OF_RANGE`
- Mapear em `resolveApiError.ts`:
  - `title`: `"Não foi possível calcular os totais"`
  - `description`: `"A soma dos valores excede o limite suportado para exibição. Reduza ou remova lançamentos de valor muito alto."`
  - `recovery`: `'none'`
- Nunca disparar logout, nunca tratar como erro de rede ou `500`, e nunca fazer retry automático na query (`shouldRetryApiQuery` retorna `false`), nem exibir botão inútil de "Tentar novamente" no `ApiErrorAlert`.
- Exibir o estado de erro específico nas telas de resumo afetadas (`accounts.summary`, `transactions.list`, `budgets.overview` e cards correspondentes no Dashboard).

### RF-05 — Compatibilidade com registros legados acima de R$ 1 bilhão
- Ao editar uma transação legada cujo `original.amountCents > 100_000_000_000` sem alterar o campo **Valor** (ex.: alterando apenas a descrição), a validação do formulário deve permitir o envio e o `PATCH /transactions/:id` deve **omitir `amountCents`**.
- Ao editar essa mesma transação legada e alterar o campo **Valor** para outro valor acima de R$ 1 bilhão, o formulário deve exibir o erro de teto máximo e impedir o envio.
- Ao alterar o campo **Valor** para um valor dentro do teto (`<= 100_000_000_000`), o envio deve incluir `amountCents` normalmente.
- Na confirmação de pendência legada via `TransactionConfirmSheet`, quando o usuário não altera o valor, o formulário também deve permitir confirmar omitindo campos inalterados (enviando patch diff-only), alinhado ao contrato de `ConfirmTransactionUseCase` no backend.

## Critérios de aceite

- [ ] Formulários de transação, conta, NFC-e e ajuste de saldo barram valores (ou delta de reajuste) acima de R$ 1 bilhão antes de enviar.
- [ ] `budget.schema.ts` permanece inalterado.
- [ ] `422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED` mostra mensagem específica e mantém o formulário preenchido.
- [ ] `422 AGGREGATE_AMOUNT_OUT_OF_RANGE` mostra estado de erro específico nas telas de resumo, sem retry automático e sem deslogar.
- [ ] Editar a descrição de um lançamento antigo acima de R$ 1 bilhão funciona e omite `amountCents` no `PATCH`.
- [ ] `npm run lint`, testes (`vitest`) e `npm run build` passam sem erros.
