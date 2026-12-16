---
area: transactions
feature: amount-limits
type: spec-tasks
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/188
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Limites De Valor E Volume Por Conta

- [x] 1. Desenho aprovado e registrado (requirements, design, decisions).
- [x] 2. Constantes `TRANSACTION_AMOUNT_CENTS_MAX` (`1e11`), `ACCOUNT_INITIAL_BALANCE_CENTS_MAX` e `ACCOUNT_VOLUME_CENTS_MAX`.
- [x] 3. Teto do saldo inicial em `Account.create` e `CreateAccountDto`.
- [x] 4. `IAccountBalanceRepository.getVolumes`, `AccountBalanceQueryPort.getAccountVolumes` e adapter.
- [x] 5. `AccountAmountLimitExceededError` e `AccountVolumeLimitService`.
- [x] 6. Integrar o serviço em criar, editar, confirmar e reajustar saldo (incluindo NFC-e via `CreateTransactionUseCase`).
- [x] 7. `AggregateAmountOutOfRangeError` e `toSafeCents` compartilhado nos três pontos.
- [x] 8. Mapear os dois `code` para `422` no `AppExceptionFilter`.
- [x] 9. Testes unitários (domínio, serviço, use cases, filtro, `toSafeCents`).
- [x] 10. Integração PostgreSQL (`transactions-account-amount-limits-postgres.integration-spec.ts`) e página em `docs/tests/integration/`.
- [x] 11. Documentação viva (`transactions`, `accounts`, `integrations/errors.md`, `errors`).
