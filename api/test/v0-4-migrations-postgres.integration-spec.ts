import { AccountType } from '@/common/models/enums';
import { ENTITIES } from '@/config/entities';
import { ContractAccountsDropLegacyVisualColumns1789400000000 } from '@/database/migrations/1789400000000-ContractAccountsDropLegacyVisualColumns';
import { AccountOrmEntity } from '@/modules/accounts/infrastructure/persistence/account.entity';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource, QueryRunner } from 'typeorm';

interface ColumnMetadataRow {
  column_name: string;
  is_nullable: 'YES' | 'NO';
  data_type: string;
  udt_name: string;
  character_maximum_length: number | null;
  column_default: string | null;
}

interface ConstraintRow {
  conname: string;
  contype: string;
  condeferrable: boolean;
  condeferred: boolean;
  definition: string;
}

describe('v0.4.0 compatibility contract (DB-COMPAT-002 Phase 2) PostgreSQL migrations', () => {
  let postgres: StartedPostgreSqlContainer | undefined;
  let dataSource: DataSource | undefined;

  const contractDropLegacyVisualColumns = new ContractAccountsDropLegacyVisualColumns1789400000000();

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('danfy_v0_4_migrations')
      .withUsername('danfy')
      .withPassword('integration-postgres-password')
      .start();

    dataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      entities: ENTITIES,
      migrations: [join(process.cwd(), 'src/database/migrations/*{.ts,.js}')],
      synchronize: false,
      logging: false,
    });
    await dataSource.initialize();
    await dataSource.runMigrations();
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
    await postgres?.stop();
  });

  describe('ContractAccountsDropLegacyVisualColumns1789400000000', () => {
    it('executes the full migration chain and removes accounts.color and accounts.icon while keeping template_id NOT NULL and FK_accounts_template intact', async () => {
      const db = requireDataSource();

      const recordedMigrations = await db.query<Array<{ name: string }>>(
        `SELECT "name" FROM "migrations" WHERE "name" = $1`,
        ['ContractAccountsDropLegacyVisualColumns1789400000000'],
      );
      expect(recordedMigrations).toEqual([{ name: 'ContractAccountsDropLegacyVisualColumns1789400000000' }]);

      const columns = await loadColumns('accounts');
      const columnNames = columns.map(column => column.column_name);
      expect(columnNames).not.toContain('color');
      expect(columnNames).not.toContain('icon');
      expect(columns).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            column_name: 'template_id',
            is_nullable: 'NO',
            udt_name: 'uuid',
          }),
        ]),
      );

      const fkConstraints = await loadForeignKeyConstraint('accounts', 'FK_accounts_template');
      expect(fkConstraints).toEqual([
        {
          conname: 'FK_accounts_template',
          contype: 'f',
          condeferrable: true,
          condeferred: true,
          definition: expect.stringContaining('REFERENCES account_templates(id)') as unknown,
        },
      ]);
    });

    it('preserves pre-existing accounts and supports v0.3.0 and v0.4.0 read/write operations after dropping color and icon', async () => {
      const db = requireDataSource();
      const userId = randomUUID();
      const templateId = randomUUID();
      const preExistingWithLegacyVisualId = randomUUID();
      const preExistingV03Id = randomUUID();

      await insertTestUser(userId, `compat-${userId}@example.com`);
      await insertCustomTemplate(templateId, userId, 'Carteira Principal');

      // Simula estado anterior à migration 1789400000000 (v0.3.0 em produção com colunas físicas legadas ainda presentes)
      await runMigration(qr => contractDropLegacyVisualColumns.down(qr));

      await db.query(
        `
          INSERT INTO "accounts" (
            "id", "user_id", "account_type", "name", "initial_balance_cents",
            "template_id", "color", "icon", "include_in_total", "is_archived", "is_default"
          ) VALUES ($1, $2, 'BANK', 'Conta Antiga', 12500, $3, 'purple', 'landmark', true, false, true)
        `,
        [preExistingWithLegacyVisualId, userId, templateId],
      );
      await db.query(
        `
          INSERT INTO "accounts" (
            "id", "user_id", "account_type", "name", "initial_balance_cents",
            "template_id", "include_in_total", "is_archived", "is_default"
          ) VALUES ($1, $2, 'INVESTMENT', 'Conta v0.3', 50000, $3, true, false, false)
        `,
        [preExistingV03Id, userId, templateId],
      );

      await runMigration(qr => contractDropLegacyVisualColumns.up(qr));

      await expect(
        db.query(
          `
            SELECT "id", "user_id", "account_type", "name", "initial_balance_cents", "template_id", "include_in_total", "is_archived", "is_default"
            FROM "accounts"
            WHERE "id" IN ($1, $2)
            ORDER BY "name" ASC
          `,
          [preExistingWithLegacyVisualId, preExistingV03Id],
        ),
      ).resolves.toEqual([
        {
          id: preExistingWithLegacyVisualId,
          user_id: userId,
          account_type: AccountType.BANK,
          name: 'Conta Antiga',
          initial_balance_cents: '12500',
          template_id: templateId,
          include_in_total: true,
          is_archived: false,
          is_default: true,
        },
        {
          id: preExistingV03Id,
          user_id: userId,
          account_type: AccountType.INVESTMENT,
          name: 'Conta v0.3',
          initial_balance_cents: '50000',
          template_id: templateId,
          include_in_total: true,
          is_archived: false,
          is_default: false,
        },
      ]);

      // Compatibilidade via AccountOrmEntity (usado por v0.3.0 e v0.4.0 sem color/icon)
      const accountRepository = db.getRepository(AccountOrmEntity);
      const ormAccountId = randomUUID();
      const savedAccount = await accountRepository.save(
        accountRepository.create({
          id: ormAccountId,
          user_id: userId,
          account_type: AccountType.CREDIT_CARD,
          name: 'Cartão v0.4',
          initial_balance_cents: 0,
          template_id: templateId,
          include_in_total: false,
          is_archived: false,
          is_default: false,
        }),
      );
      expect(savedAccount.id).toBe(ormAccountId);

      const loadedOrmAccount = await accountRepository.findOne({
        where: { id: ormAccountId, user_id: userId },
        relations: { template: true },
      });
      expect(loadedOrmAccount).toMatchObject({
        id: ormAccountId,
        user_id: userId,
        account_type: AccountType.CREDIT_CARD,
        name: 'Cartão v0.4',
        initial_balance_cents: 0,
        template_id: templateId,
        include_in_total: false,
        is_archived: false,
        is_default: false,
        template: expect.objectContaining({
          id: templateId,
          name: 'Carteira Principal',
        }) as unknown,
      });

      await accountRepository.update({ id: ormAccountId, user_id: userId }, { name: 'Cartão v0.4 Atualizado' });
      const updatedOrmAccount = await accountRepository.findOneBy({ id: ormAccountId });
      expect(updatedOrmAccount?.name).toBe('Cartão v0.4 Atualizado');

      // Compatibilidade SQL direta estilo v0.3.0/v0.4.0 sem color/icon
      const sqlAccountId = randomUUID();
      await db.query(
        `
          INSERT INTO "accounts" ("id", "user_id", "account_type", "name", "template_id")
          VALUES ($1, $2, 'BANK', 'Conta SQL v0.3/v0.4', $3)
        `,
        [sqlAccountId, userId, templateId],
      );
      await expect(
        db.query(`SELECT "id", "name", "template_id" FROM "accounts" WHERE "id" = $1`, [sqlAccountId]),
      ).resolves.toEqual([{ id: sqlAccountId, name: 'Conta SQL v0.3/v0.4', template_id: templateId }]);

      // Invariante NOT NULL em template_id permanece protegida e colunas legadas não existem mais
      await expect(
        db.query(
          `INSERT INTO "accounts" ("id", "user_id", "account_type", "name", "template_id") VALUES ($1, $2, 'BANK', 'Sem Template', NULL)`,
          [randomUUID(), userId],
        ),
      ).rejects.toMatchObject({ driverError: { code: '23502' } });

      await expect(db.query(`SELECT "color" FROM "accounts" LIMIT 1`)).rejects.toMatchObject({
        driverError: { code: '42703' },
      });
      await expect(db.query(`SELECT "icon" FROM "accounts" LIMIT 1`)).rejects.toMatchObject({
        driverError: { code: '42703' },
      });
    });

    it('supports reversible and idempotent up -> down -> up execution without data loss', async () => {
      const db = requireDataSource();
      const userId = randomUUID();
      const templateId = randomUUID();
      const accountId = randomUUID();

      await insertTestUser(userId, `reversible-${userId}@example.com`);
      await insertCustomTemplate(templateId, userId, 'Conta Reversível');
      await db.query(
        `
          INSERT INTO "accounts" ("id", "user_id", "account_type", "name", "initial_balance_cents", "template_id")
          VALUES ($1, $2, 'BANK', 'Conta Existente', 9900, $3)
        `,
        [accountId, userId, templateId],
      );

      // down(): recria color varchar(20) nullable e icon varchar(100) nullable preservando contas e template_id NOT NULL
      await runMigration(qr => contractDropLegacyVisualColumns.down(qr));
      await runMigration(qr => contractDropLegacyVisualColumns.down(qr)); // idempotência do IF NOT EXISTS

      const columnsAfterDown = await loadColumns('accounts');
      expect(columnsAfterDown).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            column_name: 'color',
            data_type: 'character varying',
            character_maximum_length: 20,
            is_nullable: 'YES',
          }),
          expect.objectContaining({
            column_name: 'icon',
            data_type: 'character varying',
            character_maximum_length: 100,
            is_nullable: 'YES',
          }),
          expect.objectContaining({
            column_name: 'template_id',
            is_nullable: 'NO',
          }),
        ]),
      );

      await expect(
        db.query(
          `SELECT "id", "name", "initial_balance_cents", "template_id", "color", "icon" FROM "accounts" WHERE "id" = $1`,
          [accountId],
        ),
      ).resolves.toEqual([
        {
          id: accountId,
          name: 'Conta Existente',
          initial_balance_cents: '9900',
          template_id: templateId,
          color: null,
          icon: null,
        },
      ]);

      // up(): remove novamente e garante idempotência com IF EXISTS
      await runMigration(qr => contractDropLegacyVisualColumns.up(qr));
      await runMigration(qr => contractDropLegacyVisualColumns.up(qr));

      const columnsAfterReUp = await loadColumns('accounts');
      const columnNamesAfterReUp = columnsAfterReUp.map(column => column.column_name);
      expect(columnNamesAfterReUp).not.toContain('color');
      expect(columnNamesAfterReUp).not.toContain('icon');
      expect(columnsAfterReUp).toEqual(
        expect.arrayContaining([expect.objectContaining({ column_name: 'template_id', is_nullable: 'NO' })]),
      );

      await expect(
        db.query(`SELECT "id", "name", "initial_balance_cents", "template_id" FROM "accounts" WHERE "id" = $1`, [
          accountId,
        ]),
      ).resolves.toEqual([
        {
          id: accountId,
          name: 'Conta Existente',
          initial_balance_cents: '9900',
          template_id: templateId,
        },
      ]);
    });
  });

  const requireDataSource = (): DataSource => {
    if (!dataSource?.isInitialized) {
      throw new Error('DataSource was not initialized');
    }
    return dataSource;
  };

  const runMigration = async (operation: (queryRunner: QueryRunner) => Promise<void>): Promise<void> => {
    const db = requireDataSource();
    const queryRunner = db.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      await operation(queryRunner);
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  };

  const loadColumns = async (tableName: string): Promise<ColumnMetadataRow[]> =>
    requireDataSource().query<ColumnMetadataRow[]>(
      `
        SELECT column_name, is_nullable, data_type, udt_name, character_maximum_length, column_default
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1
        ORDER BY ordinal_position
      `,
      [tableName],
    );

  const loadForeignKeyConstraint = async (tableName: string, constraintName: string): Promise<ConstraintRow[]> =>
    requireDataSource().query<ConstraintRow[]>(
      `
        SELECT
          c.conname,
          c.contype,
          c.condeferrable,
          c.condeferred,
          pg_get_constraintdef(c.oid) AS definition
        FROM pg_constraint c
        INNER JOIN pg_class t ON t.oid = c.conrelid
        INNER JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = $1
          AND c.conname = $2
      `,
      [tableName, constraintName],
    );

  const insertTestUser = async (userId: string, email: string): Promise<void> => {
    await requireDataSource().query(
      `
        INSERT INTO "users" ("id", "email", "status")
        VALUES ($1, $2, 'ACTIVE')
      `,
      [userId, email],
    );
  };

  const insertCustomTemplate = async (templateId: string, ownerUserId: string, name: string): Promise<void> => {
    await requireDataSource().query(
      `
        INSERT INTO "account_templates" (
          "id", "template_type", "owner_user_id", "catalog_key", "name",
          "color_token", "icon_key", "logo_storage_key", "bank_code", "ispb", "is_active"
        ) VALUES ($1, 'CUSTOM', $2, NULL, $3, 'blue', 'wallet', NULL, NULL, NULL, true)
      `,
      [templateId, ownerUserId, name],
    );
  };
});
