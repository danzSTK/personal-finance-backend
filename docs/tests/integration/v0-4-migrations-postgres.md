# `v0-4-migrations-postgres.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/v0-4-migrations-postgres.integration-spec.ts`
- Categoria: integração
- Objetivo: validar em PostgreSQL 16 real a cadeia completa de migrations até a release `v0.4.0`, a remoção física das colunas legadas `accounts.color` e `accounts.icon` (`DB-COMPAT-002` Fase 2 — `1789400000000-ContractAccountsDropLegacyVisualColumns`), a compatibilidade de leitura/escrita `v0.3.0` ↔ `v0.4.0` (inclusive via `AccountOrmEntity`) e o ciclo reversível e idempotente `up -> down -> up`.
- Fora de escopo: NestJS HTTP, Redis cache, BullMQ, workers e providers externos.

## Comportamentos comprovados

- **Cadeia completa de migrations (`dataSource.runMigrations()`):**
  - executa todas as migrations em PostgreSQL 16 limpo e registra `ContractAccountsDropLegacyVisualColumns1789400000000` na tabela `migrations`;
  - confirma em `information_schema.columns` que `accounts.color` e `accounts.icon` foram removidas;
  - confirma que `accounts.template_id` permanece `NOT NULL` (`uuid`) com a foreign key `FK_accounts_template` (`DEFERRABLE INITIALLY DEFERRED` referenciando `account_templates(id)`) intacta em `pg_constraint`.
- **Preservação de dados e compatibilidade `v0.3.0` ↔ `v0.4.0`:**
  - preserva contas pré-existentes (incluindo linhas históricas com `color`/`icon` preenchidos e linhas criadas no padrão `v0.3.0` sem essas colunas) após o `DROP COLUMN`;
  - valida operações de criação, leitura com relação `template` e atualização usando `AccountOrmEntity` e SQL direto sem `color`/`icon`, informando `template_id`;
  - confirma que `INSERT` com `template_id = NULL` continua sendo rejeitado com erro PostgreSQL `23502` (`NOT NULL`) e que consultas às colunas removidas `color` e `icon` falham com erro `42703` (`undefined_column`).
- **Reversibilidade e idempotência (`up -> down -> up`):**
  - executa `down()` duas vezes (idempotência via `ADD COLUMN IF NOT EXISTS`) e confirma a recriação de `color` (`character varying(20)`, `is_nullable: 'YES'`) e `icon` (`character varying(100)`, `is_nullable: 'YES'`), preservando registros existentes e `template_id NOT NULL`;
  - executa `up()` novamente duas vezes (idempotência via `DROP COLUMN IF EXISTS`) e confirma a remoção limpa das colunas legadas com preservação integral dos registros.

## Composição

- Componentes reais: PostgreSQL 16 (`postgres:16-alpine`), TypeORM `DataSource`/`QueryRunner`, todas as migrations do diretório `api/src/database/migrations/` (incluindo `1789400000000-ContractAccountsDropLegacyVisualColumns`), `ENTITIES` e `AccountOrmEntity`.
- Componentes mockados: nenhum; os testes usam usuários, templates customizados e contas sintéticas com UUIDs gerados por caso de teste.

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| PostgreSQL | `16-alpine` | Testcontainers, porta efêmera | sim |
| Docker | versão disponível no host/runner | daemon local ou CI | sim |

- Docker: obrigatório (container descartável via Testcontainers).
- Rede externa: apenas pull inicial da imagem `postgres:16-alpine` se ausente no cache local.
- Credenciais reais: não (banco `danfy_v0_4_migrations` e credenciais sintéticas).
- Portas: porta efêmera atribuída pelo Testcontainers.

## Isolamento e cleanup

O container PostgreSQL 16 descartável é provisionado no `beforeAll` e todas as migrations são aplicadas via `dataSource.runMigrations()`. Cada cenário gera seus próprios UUIDs e e-mails sintéticos sem compartilhar registros entre testes, e executa operações de `up`/`down` em transações explícitas do `QueryRunner`. Em `afterAll`, o `DataSource` TypeORM é encerrado (se inicializado) e o container PostgreSQL é parado com guarda opcional (`?.stop()`), garantindo cleanup seguro mesmo após falha parcial.

## Execução

```bash
# Diagnóstico direcionado
npm run test:integration -- --runTestsByPath test/v0-4-migrations-postgres.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests` (sem alteração de pipeline ou nova imagem).
- Falhas de ambiente conhecidas: falha antes dos testes com “Could not find a working container runtime strategy” indica Docker indisponível no host local.

## Quando atualizar

Atualizar esta página quando mudarem as migrations da `v0.4.0`, o comportamento do contract `DB-COMPAT-002` Fase 2, `AccountOrmEntity`, a imagem PostgreSQL ou a estratégia de cleanup.
