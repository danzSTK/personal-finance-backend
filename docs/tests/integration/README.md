---
area: tests
type: index
status: current
last_reviewed: 2026-12-24
related:
  - ../README.md
  - ./session-limit-redis.md
---

# Suítes de integração

Todas as suítes `api/test/*.integration-spec.ts` executam pelo comando agregado
`npm run test:integration`, após o build, em modo sequencial. O job de CI é
`Integration tests` e possui Docker disponível para Testcontainers.

| Suíte                                                                         | PostgreSQL | Redis cache | Redis BullMQ | Toxiproxy | Processos Nest |
| ----------------------------------------------------------------------------- | :--------: | :---------: | :----------: | :-------: | :------------: |
| [api-worker-flow](./api-worker-flow.md)                                       |     1      |      1      |      1       |    não    |  API + worker  |
| [bullmq-redis](./bullmq-redis.md)                                             |    não     |     não     |      1       |    não    |      não       |
| [database-unavailability](./database-unavailability.md)                       |     1      |      1      |  1 (mesmo)   |     1     | API + subprocessos |
| [email-params-encryption-postgres](./email-params-encryption-postgres.md)     |     1      |     não     |     não      |    não    |      não       |
| [email-template-registry-postgres](./email-template-registry-postgres.md)     |     1      |     não     |     não      |    não    |      não       |
| [email-verification-redis](./email-verification-redis.md)                     |    não     |      1      |     não      |    não    |      não       |
| [email-verification-resend-postgres](./email-verification-resend-postgres.md) |     1      |     não     |     não      |    não    |      não       |
| [fiscal-notes](./fiscal-notes.md)                                             |     1      |      1      |     não      |    não    |  stub HTTP local |
| [google-login-account-linking-postgres](./google-login-account-linking-postgres.md) |     1      |     não     |     não      |    não    |      não       |
| [google-oauth-state-redis](./google-oauth-state-redis.md)                     |    não     |      1      |     não      |    não    |      não       |
| [link-email-provider-flow](./link-email-provider-flow.md)                     |     1      |     não     |     não      |    não    |      não       |
| [observability-alerts](./observability-alerts.md)                             |    não     |      1      |     não      |    não    |      não       |
| [outbox-postgres](./outbox-postgres.md)                                       |     1      |     não     |     não      |    não    |      não       |
| [password-change-flow](./password-change-flow.md)                             |     1      |      1      |     não      |    não    |      não       |
| [password-change-postgres](./password-change-postgres.md)                     |     1      |     não     |     não      |    não    |      não       |
| [password-change-redis](./password-change-redis.md)                           |    não     |      1      |     não      |    não    |      não       |
| [refresh-token-rotation](./refresh-token-rotation.md)                         |     1      |      1      |     não      |    não    |      não       |
| [session-limit-redis](./session-limit-redis.md)                               |    não     |      1      |     não      |    não    |      não       |
| [process-config](./process-config.md)                                         |    não     |     não     |     não      |    não    |  subprocessos  |
| [worker-health-recovery](./worker-health-recovery.md)                         |     1      |      1      |      1       |     1     |      não       |
| [worker-dependency-monitor](./worker-dependency-monitor.md)                   |     1      |      1      |      1       |     1     |      não       |
| [account-templates-postgres](./account-templates-postgres.md)                 |     1      |     não     |     não      |    não    |      não       |
| [budgets-postgres](./budgets-postgres.md)                                     |     1      |     não     |     não      |    não    |      não       |
| [transactions-account-amount-limits-postgres](./transactions-account-amount-limits-postgres.md) |     1      |     não     |     não      |    não    |      não       |
| [transactions-list-search-postgres](./transactions-list-search-postgres.md) |     1      |     não     |     não      |    não    |      não       |
| [categories-subcategories-postgres-redis](./categories-subcategories-postgres-redis.md) |     1      |      1      |     não      |    não    |      não       |
| [users-password-hash-cache-postgres-redis](./users-password-hash-cache-postgres-redis.md) |     1      |      1      |     não      |    não    |      não       |
| [v0-3-migrations-postgres](./v0-3-migrations-postgres.md)                     |     1      |     não     |     não      |    não    |      não       |
| [v0-4-migrations-postgres](./v0-4-migrations-postgres.md)                     |     1      |     não     |     não      |    não    |      não       |

As imagens atuais são `postgres:16-alpine`, `redis:7-alpine` e a imagem padrão do
Testcontainers para Toxiproxy. Portas são efêmeras e nenhuma suíte acessa produção.

```bash
npm run test:integration
```

Filtros por arquivo não substituem esse comando na validação final ou na CI.
