# `v0-3-migrations-postgres.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/v0-3-migrations-postgres.integration-spec.ts`
- Categoria: integração
- Objetivo: validar em PostgreSQL 16 real o ciclo `up -> down -> up` e a compatibilidade `v0.2.0` ↔ `v0.3.0` das três migrations da release `v0.3.0`:
  - `1789100000000-ContractEmailVerificationOriginDefault` (`DB-COMPAT-001` `RETIRED`);
  - `1789100100000-ContractAccountsTemplateIdNotNull` (`DB-COMPAT-002` Fase 1);
  - `1789100200000-AddUserLastChangelogSeenAt` (feature `changelog-seen`).
- Fora de escopo: NestJS HTTP, Redis cache, BullMQ, workers e providers externos.

## Comportamentos comprovados

- **`1789100000000-ContractEmailVerificationOriginDefault`:**
  - preserva linhas históricas com `origin = 'LEGACY_UNKNOWN'` após o contract;
  - rejeita `INSERT` em `email_verification_challenges` omitindo `origin` com erro PostgreSQL `23502` (`NOT NULL`);
  - aceita escritas explícitas `'AUTOMATIC'` e `'MANUAL_RESEND'` (compatíveis com `v0.2.0` e `v0.3.0`);
  - restaura `DEFAULT 'LEGACY_UNKNOWN'` no `down` e remove novamente no `up`.
- **`1789100100000-ContractAccountsTemplateIdNotNull`:**
  - faz backfill idempotente de eventuais linhas residuais com `template_id IS NULL` (como contas de seed em bancos criados do zero) para um template `CUSTOM` do mesmo `user_id` sem alterar contas já migradas, normalizando `color` e `icon` legados pelas allowlists de `ColorToken`/`IconKey` (preservando valores válidos e convertendo valores fora da allowlist para `null`);
  - endurece `accounts.template_id` para `NOT NULL` mantendo `accounts.color` e `accounts.icon` físicas e `nullable`;
  - rejeita `INSERT` com `template_id = NULL` com erro PostgreSQL `23502`;
  - comprova compatibilidade simultânea de escritas/leituras estilo `v0.2.0` (gravando `color`, `icon` e `template_id`) e estilo `v0.3.0` (omitindo `color`/`icon`, que ficam `null`, e gravando `template_id`);
  - executa `down` (`DROP NOT NULL`) e `up` (`SET NOT NULL`) sem falhas.
- **`1789100200000-AddUserLastChangelogSeenAt` e `UserRepository.markChangelogSeen`:**
  - adiciona `users.last_changelog_seen_at` (`timestamp with time zone`, `nullable`) sem alterar usuários existentes (`null`);
  - comprova compatibilidade de `INSERT` estilo `v0.2.0` omitindo `last_changelog_seen_at`;
  - comprova persistência e leitura de `timestamptz` em `v0.3.0`;
  - executa `down` (`DROP COLUMN`) e `up` (`ADD COLUMN`) sem falhas;
  - valida `UserRepository.markChangelogSeen` em PostgreSQL real: atualização atômica `NULL -> T1`, guarda monotônica contra regressão (`T0 < T1` retorna e mantém `T1`, chamadas concorrentes convergem para o maior timestamp), preservação de mutações concorrentes em `first_name` e `avatar_asset_id`, e retorno `null` para usuário inexistente.

## Composição

- Componentes reais: PostgreSQL 16 (`postgres:16-alpine`), TypeORM `DataSource`/`QueryRunner`, `UserRepository.markChangelogSeen`, migrations históricas de pré-requisito (`1787616000000` e `1787979500000`) e as três migrations da `v0.3.0` (`1789100000000`, `1789100100000`, `1789100200000`).
- Componentes mockados: nenhum; usa tabelas-base sintéticas mínimas (`users`, `accounts`, `email_verification_challenges`, `email_messages`) recriadas antes de cada teste.

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| PostgreSQL | `16-alpine` | Testcontainers, porta efêmera | sim |
| Docker | versão disponível no host/runner | daemon local ou CI | sim |

- Docker: obrigatório (container descartável via Testcontainers).
- Rede externa: apenas pull inicial da imagem `postgres:16-alpine` se ausente no cache local.
- Credenciais reais: não (banco `danfy_v0_3_migrations` e credenciais sintéticas).
- Portas: porta efêmera atribuída pelo Testcontainers.

## Isolamento e cleanup

Em `beforeEach`, todas as tabelas usadas pelos cenários (`account_templates`, `accounts`, `email_messages`, `email_verification_challenges`, `users`) são descartadas com `DROP TABLE IF EXISTS ... CASCADE` e recriadas com dados e UUIDs sintéticos. Em `afterAll`, o `DataSource` TypeORM é encerrado (se inicializado) e o container PostgreSQL é parado com guarda opcional (`?.stop()`), garantindo cleanup seguro mesmo após falha parcial.

## Execução

```bash
# Diagnóstico direcionado
npm run test:integration -- --runTestsByPath test/v0-3-migrations-postgres.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests` (sem alteração de pipeline ou nova imagem).
- Falhas de ambiente conhecidas: falha antes dos testes com “Could not find a working container runtime strategy” indica Docker indisponível no host local.

## Quando atualizar

Atualizar esta página quando mudarem as migrations da `v0.3.0`, contratos `DB-COMPAT-001` / `DB-COMPAT-002` Fase 1, `users.last_changelog_seen_at`, imagem PostgreSQL ou estratégia de cleanup.
