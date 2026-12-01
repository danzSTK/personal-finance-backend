---
area: platform
type: spec-requirements
status: current
supersedes:
  - ../../../accounts/account-templates/specs/requirements.md
related:
  - ../../../../architecture/compatibility.md
  - ../../../../database/migration-rollout.md
  - ../../../../database/schema.md
  - ../../../accounts/account-templates/specs/requirements.md
  - ../../../auth/email-verification/specs/requirements.md
---

# Requirements — Contracts de Compatibilidade da v0.3.0 (`DB-COMPAT-001`, `DB-COMPAT-002` Fase 1, `DB-COMPAT-003`)

> [!NOTE]
> Esta especificação **substitui** os requisitos temporários de compatibilidade `expand`/`migrate` (`color`/`icon`, `accounts.template_id` nullable e reconciliação) da spec original [`docs/specs/accounts/account-templates/specs/requirements.md`](../../../accounts/account-templates/specs/requirements.md) (marcada como `historical`), além da cláusula transitória do default SQL `DEFAULT 'LEGACY_UNKNOWN'` em [`docs/specs/auth/email-verification/specs/requirements.md`](../../../auth/email-verification/specs/requirements.md).

## Objetivo

Concluir a janela de aposentadoria dos shims introduzidos na `v0.2.0` preservando integralmente a capacidade de rollback da imagem `v0.3.0` para a imagem `v0.2.0` em produção:

1. Aposentar **`DB-COMPAT-001`**: remover o `DEFAULT 'LEGACY_UNKNOWN'` de `email_verification_challenges.origin`.
2. Executar a **Fase 1 do Contract de `DB-COMPAT-002`**: endurecer `accounts.template_id` para `NOT NULL` e remover completamente da aplicação os shims legados `color`/`icon`, o dual-read/dual-write, o fallback de cache e o comando/use-case `account-templates:reconcile`, mantendo temporariamente as colunas `accounts.color` e `accounts.icon` (já `nullable`) no PostgreSQL até a `v0.4.0` para que um rollback para `v0.2.0` não quebre as consultas ORM da imagem anterior.
3. Aposentar documentalmente **`DB-COMPAT-003`**: formalizar na tabela de resumo de [`docs/architecture/compatibility.md`](../../../../architecture/compatibility.md) a aposentadoria da compatibilidade de migração RDS → PostgreSQL auto-hospedado.

## Contexto e Fontes

- Registro de compatibilidades: `docs/architecture/compatibility.md`
- Guia de rollout: `docs/database/migration-rollout.md`
- Schema atual: `docs/database/schema.md`
- Spec original de account templates: `docs/specs/accounts/account-templates/specs/`
- Spec original de verificação de e-mail: `docs/specs/auth/email-verification/specs/`
- Versão atual em produção (`main`): `v0.2.0` (que já inclui os expands de `DB-COMPAT-001`, `DB-COMPAT-002` e `DB-COMPAT-003`; a `v0.1.3` deixou de ser imagem elegível para rollback).

## Escopo (In Scope)

- **DB-COMPAT-001 (`auth`):**
  - Nova migration incremental com `ALTER TABLE "email_verification_challenges" ALTER COLUMN "origin" DROP DEFAULT`.
  - Preservar `LEGACY_UNKNOWN` na constraint `CHK_email_verification_challenges_origin` para não invalidar eventuais linhas históricas.
  - Atualizar `docs/database/schema.md` e marcar `DB-COMPAT-001` como `RETIRED` em `docs/architecture/compatibility.md`.
- **DB-COMPAT-002 — Fase 1 (`accounts`):**
  - Pré-condição operacional validada antes do deploy em produção: `SELECT count(*) FROM accounts WHERE template_id IS NULL` igual a `0`.
  - Nova migration incremental com `ALTER TABLE "accounts" ALTER COLUMN "template_id" SET NOT NULL`.
  - Manter fisicamente as colunas `accounts.color` (`nullable`) e `accounts.icon` (`nullable`) no banco durante a `v0.3.0` para compatibilidade de rollback com `v0.2.0`.
  - Remover da aplicação:
    - colunas `color` e `icon` de `AccountOrmEntity` e `AccountMapper`;
    - propriedades/métodos legados `color`, `icon`, `changerColor`, `changerIcon`, `associateTemplateForMigration` e assinaturas legadas em `Account` e `AccountFactory`;
    - `templateId` nullable no domínio/ORM/response (`templateId: string`, `template: AccountTemplateResponseDto`);
    - projeção legada `projectAccountTemplateToLegacyVisual`, dual-read/dual-write e tratamento de divergência em `CreateAccountUseCase` e `UpdateAccountUseCase`;
    - campos `color`/`icon` em `CreateAccountDto`, `UpdateAccountDto`, `AccountResponseDto`, Swagger e docs de integração;
    - erro `AccountTemplateInputConflictError` / `ACCOUNT_TEMPLATE_INPUT_CONFLICT` (pois `color`/`icon` não existem mais no contrato de entrada);
    - use-case `ReconcileLegacyAccountTemplatesUseCase`, método `findWithoutTemplateForUpdate`, CLI `src/commands/reconcile-account-templates.ts` e script npm `account-templates:reconcile`.
  - Isolar as chaves de cache Redis de `accounts` (`v2`) para evitar colisão de formato serializado entre `v0.2.0` e `v0.3.0` durante deploy/rollback.
  - Atualizar `docs/architecture/compatibility.md` registrando `DB-COMPAT-002` como pronto para o drop físico das colunas (`DROP COLUMN color`, `DROP COLUMN icon`) na `v0.4.0`.
- **DB-COMPAT-003 (`platform`):**
  - Registrar na tabela de contratos de `docs/architecture/compatibility.md` com release `v0.2.0` e estado `RETIRED`.

## Fora de Escopo (Out of Scope)

- Executar `DROP COLUMN color` e `DROP COLUMN icon` em `accounts` nesta release (adiado para a `v0.4.0` após `v0.2.0` sair da janela de rollback).
- Remover `'LEGACY_UNKNOWN'` de `CHK_email_verification_challenges_origin` (depende de confirmação futura de ausência de linhas históricas e leitores).
- Remover `ColorToken` e `IconKey` globais (continuam usados por `account_templates` customizados e `categories`).
- Alterar as migrations expand já aplicadas (`1787616000000` e `1787979500000`).

## Requisitos Funcionais e Operacionais

1. **DB-COMPAT-001 — `origin` sem default silencioso**
   - WHEN uma inserção em `email_verification_challenges` omitir a coluna `origin`
   - THE SYSTEM SHALL rejeitar a operação no PostgreSQL por violação de `NOT NULL`.
   - WHEN a aplicação (`v0.2.0` ou `v0.3.0`) criar um challenge com `origin = 'AUTOMATIC'` ou `'MANUAL_RESEND'`
   - THE SYSTEM SHALL persistir normalmente.
   - WHEN existirem linhas históricas com `origin = 'LEGACY_UNKNOWN'`
   - THE SYSTEM SHALL preservá-las válidas sob a constraint `CHK_email_verification_challenges_origin`.

2. **DB-COMPAT-002 Fase 1 — `template_id` obrigatório no banco e no domínio**
   - WHEN uma inserção ou atualização em `accounts` tentar persistir `template_id = NULL`
   - THE SYSTEM SHALL rejeitar a operação no PostgreSQL por violação de `NOT NULL`.
   - WHEN `Account` for criado ou reconstituído no domínio
   - THE SYSTEM SHALL exigir `templateId` string não vazia.
   - WHEN `POST /accounts` ou `PATCH /accounts/:id` receber payload com campos legados `color` ou `icon`
   - THE SYSTEM SHALL rejeitar os campos não pertencentes ao DTO conforme a política global de `ValidationPipe` (`forbidNonWhitelisted`).
   - WHEN `POST /accounts`, `PATCH /accounts/:id` ou `GET /accounts` responder ao cliente
   - THE SYSTEM SHALL retornar `templateId` (não nulo) e `template`, sem os campos legados `color` e `icon`.

3. **DB-COMPAT-002 Fase 1 — Remoção do reconciliador**
   - WHEN a release `v0.3.0` for construída e empacotada
   - THE SYSTEM SHALL não conter mais `ReconcileLegacyAccountTemplatesUseCase`, `src/commands/reconcile-account-templates.ts`, `findWithoutTemplateForUpdate` nem o script `account-templates:reconcile`.

4. **Compatibilidade de Deploy e Rollback (`v0.2.0` <-> `v0.3.0`)**
   - WHEN a migration da `v0.3.0` já estiver aplicada e ocorrer rollback para a imagem `v0.2.0`
   - THE SYSTEM SHALL manter `v0.2.0` totalmente funcional para leituras e escritas em `accounts` e `email_verification_challenges` (colunas `accounts.color` e `accounts.icon` permanecem presentes e `nullable`; `v0.2.0` grava `template_id` não nulo e `origin` explícito).
   - WHEN `v0.2.0` e `v0.3.0` compartilharem o mesmo Redis durante transição ou rollback
   - THE SYSTEM SHALL evitar desserialização incompatível de contas em cache usando versionamento de chave em `CacheKeys.accounts`.

5. **Governança documental**
   - WHEN o contract for implementado
   - THE SYSTEM SHALL atualizar `docs/database/schema.md`, `docs/architecture/compatibility.md`, `docs/accounts/**`, `docs/integrations/accounts/**`, `docs/integrations/errors.md` e `docs/tests/**` na mesma entrega.

## Casos Limite

- **Banco com `accounts.template_id IS NULL` em produção:** o pré-check SQL `SELECT count(*) FROM accounts WHERE template_id IS NULL;` continua recomendado antes do deploy (podendo ser reconciliado previamente ainda sob `v0.2.0` caso necessário). Como rede de segurança, a própria migration `1789100100000-ContractAccountsTemplateIdNotNull` executa antes do `SET NOT NULL` um CTE idempotente de backfill que cria templates `CUSTOM` para quaisquer linhas residuais (normalizando `color` e `icon` legados pelas allowlists de `ColorToken` e `IconKey`, descartando valores inválidos como `NULL`), sendo no-op em bases já reconciliadas.
- **Conta criada sem campo `template` no `POST /accounts`:** `template` continua opcional no request; quando omitido, o backend cria um template `CUSTOM` privado com `colorToken: null` e `iconKey: null` (comportamento preservado).
- **Atualização de nome da conta com template `CUSTOM`:** continua sincronizando `customTemplate.name` com `account.name` (sem precisar de dual-write em `accounts.color`/`icon`).
- **Rollback da migration (`down`):** `down()` deve restaurar `accounts.template_id` para `DROP NOT NULL` e `email_verification_challenges.origin` para `SET DEFAULT 'LEGACY_UNKNOWN'`, permitindo teste `up -> down -> up` em PostgreSQL real.

## Critérios de Aceite

- [x] Migration nova validada em PostgreSQL 16 real com `up -> down -> up`, comprovando:
  - rejeição de `accounts.template_id IS NULL` e `email_verification_challenges.origin` omitido após `up`;
  - funcionamento integral de operações equivalentes a `v0.2.0` (lendo/escrevendo `accounts.color`, `accounts.icon`, `accounts.template_id` não nulo e `origin` explícito) após `up`;
  - funcionamento integral de operações equivalentes a `v0.3.0` (sem tocar `accounts.color`/`icon`) após `up`.
- [x] Nenhuma referência ativa a `accounts.color`/`accounts.icon`, `projectAccountTemplateToLegacyVisual`, `ReconcileLegacyAccountTemplatesUseCase` ou `account-templates:reconcile` restante no código de produção de `accounts`.
- [x] `POST /accounts`, `PATCH /accounts/:id` e `GET /accounts` não retornam mais `color`/`icon` e rejeitam `color`/`icon` no body.
- [x] `npm run build`, `npm run typecheck`, `npm run lint:check`, testes unitários, E2E e integração relevantes verdes.
- [x] `docs/database/schema.md`, `docs/architecture/compatibility.md` e docs de `accounts`/integrações atualizados.
