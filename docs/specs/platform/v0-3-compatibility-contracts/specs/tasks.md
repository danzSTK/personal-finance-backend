---
area: platform
type: spec-tasks
status: current
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks — Contracts de Compatibilidade da v0.3.0 (`DB-COMPAT-001`, `DB-COMPAT-002` Fase 1, `DB-COMPAT-003`)

## Migrations e Banco

- [x] 1. Criar migration `1789100000000-ContractEmailVerificationOriginDefault.ts` (`ALTER TABLE "email_verification_challenges" ALTER COLUMN "origin" DROP DEFAULT` e `down` simétrico).
- [x] 2. Criar migration `1789100100000-ContractAccountsTemplateIdNotNull.ts` (`ALTER TABLE "accounts" ALTER COLUMN "template_id" SET NOT NULL` e `down` simétrico, mantendo colunas físicas `color` e `icon` intactas).

## Domínio e Aplicação (`accounts`)

- [x] 3. Refatorar `Account` (`account.entity.ts`) e `AccountFactory` (`account.factory.ts`) para exigir `templateId: string` e remover `color`, `icon`, `changerColor`, `changerIcon`, `associateTemplateForMigration` e parâmetros legados de `changeTemplate`.
- [x] 4. Remover `account-template-legacy-visual.ts` (e spec), `reconcile-legacy-account-templates/` (use-case e spec) e `account-template-input-conflict.error.ts` (e export/mapeamento no `app-exception.filter.ts`).
- [x] 5. Atualizar `CreateAccountUseCase`, `CreateAccountUseCaseInput`, `CreateDefaultAccountUseCase`, `UpdateAccountUseCase`, `UpdateAccountPatch` e `ListAccountsUseCase` removendo dual-read/dual-write e campos legados `color`/`icon`.

## Infraestrutura, Cache, CLI e HTTP (`accounts`)

- [x] 6. Atualizar `AccountOrmEntity` (`template_id` não nulo; remover propriedades `color`/`icon`), `AccountMapper`, `IAccountRepository`, `AccountRepository` e `CachedAccountRepository` (removendo `color`, `icon` e `findWithoutTemplateForUpdate`).
- [x] 7. Versionar as chaves Redis de `accounts` para `v2` em `CacheKeys` (`cache-keys.factory.ts`) para isolar o formato serializado entre `v0.2.0` e `v0.3.0`.
- [x] 8. Deletar `api/src/commands/reconcile-account-templates.ts` e remover o script `account-templates:reconcile` de `api/package.json`.
- [x] 9. Atualizar `CreateAccountDto`, `UpdateAccountDto`, `AccountResponseDto` e `AccountsController` removendo `color`/`icon` e atualizando metadados Swagger (`templateId` não nulo).

## Testes

- [x] 10. Atualizar testes unitários de `accounts` e módulos que mockam `IAccountRepository` (ex.: `transaction-reference-validator.service.spec.ts`, `account-balance-lock.adapter.spec.ts`).
- [x] 11. Atualizar `api/test/account-templates.e2e-spec.ts` para o contrato final sem `color`/`icon` (incluindo rejeição de campos legados no payload).
- [x] 12. Atualizar/adicionar testes de integração PostgreSQL provando `up/down/up` das duas novas migrations e compatibilidade operacional tanto com `v0.2.0` (rollback) quanto com `v0.3.0`.

## Documentação e Governança

- [x] 13. Atualizar `docs/architecture/compatibility.md`: preencher release `v0.2.0`, marcar `DB-COMPAT-001` e `DB-COMPAT-003` como `RETIRED`, e atualizar `DB-COMPAT-002` para Fase 1 concluída (Fase 2 `DROP COLUMN` agendada para `v0.4.0`).
- [x] 14. Atualizar `docs/database/schema.md`, `docs/accounts/**`, `docs/integrations/accounts/**`, `docs/integrations/errors.md` e `docs/tests/**`.
- [x] 15. Executar `npm run build`, `npm run typecheck`, `npm run lint:check`, testes unitários, E2E e integração relevantes.

## Contract Futuro — `v0.4.0` (`DB-COMPAT-002` Fase 2)

Liberado após `v0.3.0` consolidada em produção desde `2026-12-02` e saída de `v0.2.0` de `previous.env`:

- [x] 16. Criar migration `DROP COLUMN color` e `DROP COLUMN icon` em `accounts` (`1789400000000-ContractAccountsDropLegacyVisualColumns.ts`, com cobertura de integração em `api/test/v0-4-migrations-postgres.integration-spec.ts`).
- [x] 17. Remover `color` e `icon` de `docs/database/schema.md` e marcar `DB-COMPAT-002` como `RETIRED` em `docs/architecture/compatibility.md` (e atualizar `docs/accounts/**`).
