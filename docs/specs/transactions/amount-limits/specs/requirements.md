---
area: transactions
feature: amount-limits
type: spec-requirements
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/188
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../transactions/concepts/transaction-amount.md
  - ../../../../transactions/decisions/amount-and-volume-limits.md
  - ../../../../accounts/reference/invariants.md
  - ../../../../integrations/errors.md
---

# Requirements - Limites De Valor E Volume Por Conta

## Estado De Aprovação

Desenho aprovado pelo responsável pelo produto em 2026-12-16. Cobre a issue #188.
Fora de escopo: `CHECK` de banco para o teto de negócio, política de saldo negativo
(issue #51) e frontend.

## Contexto

Valores monetários são inteiros seguros em centavos. O teto por lançamento era
`Number.MAX_SAFE_INTEGER`; um único lançamento válido levava a soma agregada para
fora da faixa segura. As conversões `toSafeCents` lançavam `Error` genérico e
`GET /accounts`, `GET /accounts/summary`, `GET /transactions` (resumo) e
`GET /budgets` passavam a responder `500` com alerta `CRITICAL` a cada chamada.
`POST /transactions/balance-adjustments` também falhava, então o ajuste de saldo
não servia para corrigir.

## Requisitos

### REQ-001 - Teto Por Lançamento

**THE SYSTEM SHALL** rejeitar `amountCents` maior que `TRANSACTION_AMOUNT_CENTS_MAX`
(`100_000_000_000`, R$ 1 bilhão) no DTO (`400 VALIDATION_ERROR`) e no domínio
(`400 INVALID_TRANSACTION`), em criação, edição e confirmação com patch.

### REQ-002 - Teto Do Saldo Inicial

**THE SYSTEM SHALL** rejeitar `initialBalanceCents` maior que
`ACCOUNT_INITIAL_BALANCE_CENTS_MAX` (`100_000_000_000`) no DTO de criação de conta
(`400 VALIDATION_ERROR`) e na criação da entidade `Account` (`400 INVALID_ACCOUNT`).
Contas já persistidas acima do teto continuam reconstituíveis e editáveis nos demais campos.

### REQ-003 - Invariante De Volume Por Conta

**WHEN** uma escrita aumentaria o volume de uma conta
**THE SYSTEM SHALL** garantir `initial_balance_cents + SUM(amount_cents) <= Number.MAX_SAFE_INTEGER`,
somando todos os lançamentos não excluídos da conta (qualquer status e tipo, incluindo
a perna de origem e a de destino de `TRANSFER`).

### REQ-004 - Fluxos Cobertos

**THE SYSTEM SHALL** aplicar REQ-003 dentro da mesma transação de banco, depois do
lock das contas e antes de persistir, em: criar lançamento (incluindo importação de
NFC-e), editar lançamento (aumento de valor, troca de conta; o tipo é imutável, ver
DEC-012 de `core`), confirmar pendência **com patch** que aumente o volume, criar transferência
(ambas as contas) e criar reajuste de saldo. Confirmar sem patch não altera o volume e
não consulta o volume.

### REQ-005 - Erro Tipado Na Violação

**IF** a escrita violaria REQ-003
**THEN THE SYSTEM SHALL** responder `422` com `code = ACCOUNT_AMOUNT_LIMIT_EXCEEDED`,
`details: null`, sem persistir nada e sem alerta `CRITICAL`.

### REQ-006 - Estouro Residual De Agregados

**WHEN** uma agregação entre contas (resumo de contas, resumo da listagem de
transações, visão e limites de orçamentos) exceder a faixa de inteiro seguro
**THE SYSTEM SHALL** responder `422` com `code = AGGREGATE_AMOUNT_OUT_OF_RANGE`,
`details: null`, nunca `500`/`CRITICAL`. Dado não numérico ou não inteiro vindo do
banco continua sendo erro interno.

### REQ-007 - Dados Legados

**THE SYSTEM SHALL** permitir que o usuário recupere uma conta legada acima do volume
seguro: edições que não aumentam o volume (descrição, redução de valor, remoção) não
são bloqueadas pela invariante.

### REQ-008 - Documentação

**THE SYSTEM SHALL** documentar os tetos, a invariante e os novos `code` em
`docs/transactions/`, `docs/accounts/`, `docs/integrations/errors.md` e `docs/errors/`.
