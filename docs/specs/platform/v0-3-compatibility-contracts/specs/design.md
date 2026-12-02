---
area: platform
type: spec-design
status: current
related:
  - ./requirements.md
  - ./decisions.md
  - ../../../../architecture/compatibility.md
  - ../../../../database/migration-rollout.md
  - ../../../../database/schema.md
---

# Design — Contracts de Compatibilidade da v0.3.0 (`DB-COMPAT-001`, `DB-COMPAT-002` Fase 1, `DB-COMPAT-003`)

## Classificação de Rollout e Matriz N / N+1

- **Code N:** imagem `v0.2.0` (atualmente em produção; grava `origin` explícito em `email_verification_challenges`, grava `template_id` não nulo em `accounts`, e ainda mapeia `accounts.color` e `accounts.icon` no `AccountOrmEntity`).
- **Code N+1:** imagem `v0.3.0`.
- **Tipo de mudança:** **Contract** (`DB-COMPAT-001` completo; `DB-COMPAT-002` Fase 1 — endurecimento de `template_id NOT NULL` + remoção de shims de aplicação; `DB-COMPAT-003` aposentadoria documental).

### Matriz Obrigatória

| Combinação | Compatível? | Motivo / Ordem |
| --- | --- | --- |
| Code N (`v0.2.0`) antes da migration | sim | baseline em produção |
| Code N (`v0.2.0`) depois da migration | **sim** | `v0.2.0` já grava `origin` explícito e `template_id` não nulo; `accounts.color` e `accounts.icon` permanecem na tabela como `nullable` |
| Code N+1 (`v0.3.0`) antes da migration | sim (com ordem padrão) | `v0.3.0` não escreve `color`/`icon` (já são `nullable`), escreve `template_id` não nulo e `origin` explícito; deploy executa migrations antes da ativação |
| Code N+1 (`v0.3.0`) depois da migration | **sim** | estado alvo da `v0.3.0` |

### Ordem Operacional e Rollback

1. **Pré-check recomendado em produção (antes de trocar a imagem `v0.2.0`):**
   ```sql
   SELECT count(*) FROM accounts WHERE template_id IS NULL;
   ```
   Recomenda-se confirmar retorno `0` (podendo reconciliar previamente eventuais linhas pendentes ainda sob `v0.2.0` antes da troca da imagem). Como rede de segurança para ambientes com linhas residuais (como seeds de bancos criados do zero), a própria migration `1789100100000-ContractAccountsTemplateIdNotNull.ts` executa antes do `SET NOT NULL` um CTE idempotente de backfill com normalização por allowlist de `ColorToken`/`IconKey` (descartando valores inválidos como `NULL`).
2. **Deploy `v0.3.0`:** pipeline executa `migration:run:prod` antes de ativar API e worker.
3. **Rollback para `v0.2.0` (se necessário):** basta trocar a imagem para `v0.2.0` sem reverter banco; as colunas `accounts.color`/`accounts.icon` continuam presentes e `nullable`, e as chaves Redis de `accounts` não colidem porque `v0.3.0` usa prefixo `accounts:v2:*`.
4. **Fase 2 de `DB-COMPAT-002` (futura `v0.4.0`):** assim que `v0.3.0` for o rollback mínimo (`v0.2.0` fora de `previous.env`), uma migration enxuta executará `DROP COLUMN color` e `DROP COLUMN icon` sem alterações de código de aplicação.

## Banco de Dados e Migrations

### Migration única ou separadas?

Criar **duas migrations pequenas e independentes** (ou uma por domínio) — preferir **uma migration por contrato** para clareza de auditoria e rastreabilidade por ID:

1. **`1789100000000-ContractEmailVerificationOriginDefault.ts`** (`DB-COMPAT-001`):
   - `up`:
     ```sql
     ALTER TABLE "email_verification_challenges"
     ALTER COLUMN "origin" DROP DEFAULT;
     ```
   - `down`:
     ```sql
     ALTER TABLE "email_verification_challenges"
     ALTER COLUMN "origin" SET DEFAULT 'LEGACY_UNKNOWN';
     ```
   - Lock: `ACCESS EXCLUSIVE` somente em catálogo (`DROP DEFAULT` é instantâneo em PostgreSQL, sem reescrita de tabela).

2. **`1789100100000-ContractAccountsTemplateIdNotNull.ts`** (`DB-COMPAT-002` Fase 1):
   - `up`:
     1. Executa primeiro um CTE idempotente de segurança que cria um template `CUSTOM` (pertencente ao `user_id` da conta, preservando `name` e normalizando `color`/`icon` legados pelas allowlists explícitas de `ColorToken` e `IconKey` via `LOWER(BTRIM(...))`, descartando qualquer valor fora da allowlist como `NULL`) **apenas** para eventuais linhas residuais com `template_id IS NULL` (por exemplo, as 2 contas inseridas pela migration histórica `1766307162439-SeedData` em bancos criados do zero no CI/Testcontainers/dev; em produção já reconciliada, o CTE é um no-op que toca 0 linhas).
     2. Em seguida endurece a coluna:
     ```sql
     ALTER TABLE "accounts"
     ALTER COLUMN "template_id" SET NOT NULL;
     ```
   - `down`:
     ```sql
     ALTER TABLE "accounts"
     ALTER COLUMN "template_id" DROP NOT NULL;
     ```
   - Lock: `ACCESS EXCLUSIVE` curto para validação de não-nulidade em `accounts`.
   - Nota: `accounts.color` e `accounts.icon` **não** são removidas nesta migration.

### Impacto em `docs/database/schema.md`

- `email_verification_challenges.origin`: alterar de `not null default 'LEGACY_UNKNOWN'` para `not null`, removendo a nota de shim temporário de default.
- `accounts.template_id`: alterar de `nullable` para `not null`, removendo a nota de nulabilidade temporária.
- `accounts.color` e `accounts.icon`: manter documentadas como `nullable` com nota clara: *"Coluna física legada não utilizada pela aplicação; mantida temporariamente para rollback seguro para `v0.2.0` até `DB-COMPAT-002` Fase 2 (`DROP COLUMN` na `v0.4.0`)."*

## Arquitetura e Camadas Tocadas (`accounts`)

### Domain (`api/src/modules/accounts/domain/`)

- **`entities/account.entity.ts`**:
  - `AccountProps`: `templateId: string` (obrigatório); remover `color` e `icon`.
  - Remover getters `color` e `icon`.
  - Remover métodos `changerColor`, `changerIcon` e `associateTemplateForMigration`.
  - Simplificar `changeTemplate(templateId: string): void` removendo `legacyColor`, `legacyIcon` e validações de `isColorToken`/`isIconKey`.
  - Validar em `Account.create`: `templateId.trim() !== ''`, lançando `InvalidAccountError` se vazio.
- **`factories/account.factory.ts`**:
  - `CreateManualAccountInput`: receber `templateId: string`, remover `color` e `icon`.
  - `createDefaultCashAccount(userId: string, templateId: string)`: receber `templateId: string`.
- **`repositories/account.repository.interface.ts`**:
  - Remover `findWithoutTemplateForUpdate`.

### Application (`api/src/modules/accounts/application/`)

- **Remover arquivos:**
  - `models/account-template-legacy-visual.ts` e `models/account-template-legacy-visual.spec.ts`
  - `use-cases/reconcile-legacy-account-templates/reconcile-legacy-account-templates.use-case.ts` e `.spec.ts`
  - `errors/account-template-input-conflict.error.ts` (remover export de `application/errors/index.ts`)
- **`use-cases/create-account/`**:
  - `create-account.dto.ts`: remover `color` e `icon` de `CreateAccountUseCaseInput`.
  - `create-account.use-case.ts`: remover `ensureVisualInputIsUnambiguous`, `projectAccountTemplateToLegacyVisual`, fallback legado em `resolveTemplate`; criar o template antes de chamar `AccountFactory.createManualAccount({ ...data, templateId: template.id }, shouldSetAsDefault)`.
- **`use-cases/create-default-account/create-default-account.use-case.ts`**:
  - Criar e salvar o template customizado (`name: 'Carteira'`, `colorToken: null`, `iconKey: null`) antes de instanciar `AccountFactory.createDefaultCashAccount(userId, savedTemplate.id)`.
- **`use-cases/update-account/`**:
  - `update-account.dto.ts`: remover `color` e `icon` de `UpdateAccountPatch`.
  - `update-account.use-case.ts`: remover `projectAccountTemplateToLegacyVisual`, `hasLegacyVisualPatch`, detecção `legacyDiverged`, `AccountTemplateInputConflictError`; chamar `account.changeTemplate(template.id)`.
  - Se o `template` não vier no patch e o template atual for `CUSTOM` com nome diferente de `account.name`, continuar atualizando `custom.name`.
  - Se `current` template não for encontrado (estado corrompido improvável devido à FK), manter criação defensiva ou lançar `AccountTemplateNotFoundError`? Manter fallback de segurança mínimo ou lançar erro de integridade? Como `FK_accounts_template` garante existência, `findByIdsForRendering` sempre retorna o template (institucional ou custom do próprio owner); se retornar vazio (integridade corrompida), lançar `AccountTemplateNotFoundError` — não criar silenciosamente um template fantasma.
- **`use-cases/list-accounts/`**:
  - `list-accounts.use-case.ts`: `account.templateId` é sempre string; carregar templates diretamente com `accounts.map(a => a.templateId)`.

### Infrastructure (`api/src/modules/accounts/infrastructure/` e `api/src/commands/` e `api/src/common/`)

- **`persistence/account.entity.ts` (`AccountOrmEntity`)**:
  - Alterar `@Column('uuid', { nullable: false }) template_id: string;` e relação `template` com `nullable: false`.
  - Remover `@Column() color` e `@Column() icon` (as colunas físicas permanecem no Postgres, mas TypeORM não as seleciona nem escreve).
- **`mappers/account.mapper.ts`**:
  - Remover mapeamento de `color` e `icon`.
- **`persistence/account.repository.ts`**:
  - Remover `findWithoutTemplateForUpdate`.
- **`persistence/cached-account.repository.ts`**:
  - Remover `color` e `icon` de `CachedAccount`, `serializeAccount`, `hydrateAccount`.
  - `templateId: string` em `CachedAccount`.
  - Remover `findWithoutTemplateForUpdate`.
- **`api/src/common/utils/cache-keys.factory.ts`**:
  - Versionar chaves de `accounts` para `v2` (`accounts:v2:id:...`, `accounts:v2:list:user:...`, `accounts:v2:user:...:type:...`) para isolamento total contra cache de `v0.2.0` durante transição e rollback.
- **`api/src/common/filters/app-exception.filter.ts`**:
  - Remover mapeamento de `ACCOUNT_TEMPLATE_INPUT_CONFLICT` (ou verificar se algum outro módulo usa — confirmado que é exclusivo de `accounts`).
- **Remover comando CLI:**
  - Deletar `api/src/commands/reconcile-account-templates.ts`.
  - Remover script `account-templates:reconcile` de `api/package.json`.

### Presentation (`api/src/modules/accounts/presentation/`)

- **`dto/create-account.dto.ts`**: remover `color` e `icon` (e atualizar descrição Swagger de `template`).
- **`dto/update-account.dto.ts`**: remover `color`, `icon` e o método estático não utilizado `fromDomain` (que ainda lia `account.color`/`account.icon`).
- **`dto/account.response.dto.ts`**: remover `color` e `icon`; marcar `templateId` como `nullable: false` (`string`).
- **`http/accounts.controller.ts`**: remover `color` e `icon` ao chamar `createAccountUseCase.execute`.

## Impacto em Testes

- **Unitários (`*.spec.ts`)**:
  - Atualizar `create-account.use-case.spec.ts`, `update-account.use-case.spec.ts`, `list-accounts.use-case.spec.ts`, `cached-account.repository.spec.ts`, `account-balance-lock.adapter.spec.ts`, `transaction-reference-validator.service.spec.ts` (removendo mocks de `findWithoutTemplateForUpdate` e assertions de `color`/`icon`/`AccountTemplateInputConflictError`).
  - Remover `account-template-legacy-visual.spec.ts` e `reconcile-legacy-account-templates.use-case.spec.ts`.
  - Adicionar testes unitários em `account.entity.spec.ts` (ou existente) validando `templateId` obrigatório e `changeTemplate(templateId)`.
- **E2E (`api/test/account-templates.e2e-spec.ts`)**:
  - Remover assertions de `color`/`icon` na resposta e teste de conflito `template + color`; adicionar teste confirmando que `color`/`icon` enviados no body são rejeitados com `400` pela validação estrita (`forbidNonWhitelisted`) e que a resposta contém `templateId` + `template` sem `color`/`icon`.
  - Atualizar `docs/tests/e2e/account-templates.md`.
- **Integração PostgreSQL**:
  - Preservar `api/test/account-templates-postgres.integration-spec.ts` testando a expand histórica (ou atualizar removendo import/uso do reconciler caso importe algo removido — verificar!).
  - Adicionar cenários (na suíte existente ou em `api/test/v0-3-compatibility-contracts-postgres.integration-spec.ts`) validando as duas novas migrations com PostgreSQL 16 real (`up/down/up`), incluindo compatibilidade de operações `v0.2.0` e `v0.3.0` após o contract!
  - Atualizar `docs/tests/integration/` conforme `test-suite-governance`.

## Impacto em Documentação

- `docs/architecture/compatibility.md`:
  - Atualizar `Introduzida em` para `v0.2.0` em `DB-COMPAT-001`, `DB-COMPAT-002` e `DB-COMPAT-003`;
  - Marcar `DB-COMPAT-001` e `DB-COMPAT-003` como `RETIRED` (na `v0.3.0`);
  - Atualizar `DB-COMPAT-002` para refletir Fase 1 concluída na `v0.3.0` (`template_id NOT NULL` + remoção dos shims de código/reconciler) e Fase 2 pendente para `v0.4.0` (`DROP COLUMN color`, `DROP COLUMN icon`).
- `docs/database/schema.md`: refletir `origin` sem default, `accounts.template_id` `not null`, e nota das colunas legadas `color`/`icon` mantidas até Fase 2.
- `docs/accounts/**`: atualizar `concepts/account.md`, `flows/update-account.md`, `reference/invariants.md`, `reference/account-template-catalog-operations.md`.
- `docs/integrations/accounts/**` e `docs/integrations/errors.md`: remover campos deprecated `color`/`icon` e erro `ACCOUNT_TEMPLATE_INPUT_CONFLICT`.
