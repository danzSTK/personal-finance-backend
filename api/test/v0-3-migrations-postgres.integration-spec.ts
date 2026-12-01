import { AddEmailVerificationResendState1787616000000 } from '@/database/migrations/1787616000000-AddEmailVerificationResendState';
import { ExpandAccountTemplates1787979500000 } from '@/database/migrations/1787979500000-ExpandAccountTemplates';
import { ContractEmailVerificationOriginDefault1789100000000 } from '@/database/migrations/1789100000000-ContractEmailVerificationOriginDefault';
import { ContractAccountsTemplateIdNotNull1789100100000 } from '@/database/migrations/1789100100000-ContractAccountsTemplateIdNotNull';
import { AddUserLastChangelogSeenAt1789100200000 } from '@/database/migrations/1789100200000-AddUserLastChangelogSeenAt';
import { UserOrmEntity } from '@/modules/users/infrastructure/persistence/user-orm-entity';
import { UserRepository } from '@/modules/users/infrastructure/persistence/user.repository';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { randomUUID } from 'node:crypto';
import { DataSource, QueryRunner, Repository } from 'typeorm';

interface ColumnMetadataRow {
  column_name: string;
  is_nullable: 'YES' | 'NO';
  column_default: string | null;
  data_type: string;
}

describe('v0.3.0 compatibility contracts and changelog-seen PostgreSQL migrations', () => {
  let postgres: StartedPostgreSqlContainer;
  let dataSource: DataSource;

  const expandEmailVerification = new AddEmailVerificationResendState1787616000000();
  const expandAccountTemplates = new ExpandAccountTemplates1787979500000();
  const contractEmailVerificationOrigin = new ContractEmailVerificationOriginDefault1789100000000();
  const contractAccountsTemplateId = new ContractAccountsTemplateIdNotNull1789100100000();
  const addUserLastChangelogSeenAt = new AddUserLastChangelogSeenAt1789100200000();

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('danfy_v0_3_migrations')
      .withUsername('danfy')
      .withPassword('integration-postgres-password')
      .start();
    dataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      synchronize: false,
      logging: false,
    });
    await dataSource.initialize();
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
    await postgres?.stop();
  });

  beforeEach(async () => {
    await dataSource.query('DROP TABLE IF EXISTS "account_templates" CASCADE');
    await dataSource.query('DROP TABLE IF EXISTS "accounts" CASCADE');
    await dataSource.query('DROP TABLE IF EXISTS "email_messages" CASCADE');
    await dataSource.query('DROP TABLE IF EXISTS "email_verification_challenges" CASCADE');
    await dataSource.query('DROP TABLE IF EXISTS "users" CASCADE');
    await dataSource.query(`
      CREATE OR REPLACE FUNCTION "set_updated_at"() RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await dataSource.query(`
      CREATE TABLE "users" (
        "id" uuid PRIMARY KEY,
        "email" varchar(255) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await dataSource.query(`
      CREATE TABLE "accounts" (
        "id" uuid PRIMARY KEY,
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "name" varchar(255) NOT NULL DEFAULT 'Conta',
        "color" varchar(20),
        "icon" varchar(100),
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await dataSource.query(`
      CREATE TABLE "email_verification_challenges" (
        "id" uuid PRIMARY KEY,
        "user_id" uuid NOT NULL,
        "purpose" varchar(50) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await dataSource.query(`
      CREATE TABLE "email_messages" (
        "id" uuid PRIMARY KEY,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
  });

  it('contracts email_verification_challenges.origin default while preserving LEGACY_UNKNOWN rows and up/down/up', async () => {
    const legacyChallengeId = randomUUID();
    const userId = randomUUID();
    await dataSource.query(
      `INSERT INTO "email_verification_challenges" ("id", "user_id", "purpose") VALUES ($1, $2, 'EMAIL_VERIFICATION')`,
      [legacyChallengeId, userId],
    );
    await runMigration(qr => expandEmailVerification.up(qr));

    await runMigration(qr => contractEmailVerificationOrigin.up(qr));

    await expect(
      dataSource.query(`SELECT "origin" FROM "email_verification_challenges" WHERE "id" = $1`, [legacyChallengeId]),
    ).resolves.toEqual([{ origin: 'LEGACY_UNKNOWN' }]);

    await expect(
      dataSource.query(
        `INSERT INTO "email_verification_challenges" ("id", "user_id", "purpose") VALUES ($1, $2, 'EMAIL_VERIFICATION')`,
        [randomUUID(), randomUUID()],
      ),
    ).rejects.toMatchObject({ driverError: { code: '23502' } });

    await dataSource.query(
      `
        INSERT INTO "email_verification_challenges" ("id", "user_id", "purpose", "origin")
        VALUES ($1, $2, 'EMAIL_VERIFICATION', 'AUTOMATIC')
      `,
      [randomUUID(), randomUUID()],
    );
    await dataSource.query(
      `
        INSERT INTO "email_verification_challenges" ("id", "user_id", "purpose", "origin")
        VALUES ($1, $2, 'EMAIL_VERIFICATION', 'MANUAL_RESEND')
      `,
      [randomUUID(), randomUUID()],
    );

    await runMigration(qr => contractEmailVerificationOrigin.down(qr));
    const afterDown = await loadColumns('email_verification_challenges');
    expect(afterDown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          column_name: 'origin',
          is_nullable: 'NO',
          column_default: expect.stringContaining('LEGACY_UNKNOWN') as unknown,
        }),
      ]),
    );

    await runMigration(qr => contractEmailVerificationOrigin.up(qr));
    const afterReUp = await loadColumns('email_verification_challenges');
    expect(afterReUp).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          column_name: 'origin',
          is_nullable: 'NO',
          column_default: null,
        }),
      ]),
    );
  });

  it('sets accounts.template_id NOT NULL while preserving rollback compatibility with v0.2.0 and up/down/up', async () => {
    await runMigration(qr => expandAccountTemplates.up(qr));

    const userId = randomUUID();
    const templateId = randomUUID();
    const existingAccountId = randomUUID();
    const legacyNullAccountId = randomUUID();
    const invalidLegacyNullAccountId = randomUUID();
    await dataSource.query(`INSERT INTO "users" ("id", "email") VALUES ($1, 'user@example.com')`, [userId]);
    await dataSource.query(
      `
        INSERT INTO "account_templates" (
          "id", "template_type", "catalog_key", "name", "color_token",
          "logo_storage_key", "bank_code", "ispb"
        ) VALUES ($1, 'INSTITUTIONAL', 'nubank', 'Nubank', 'nubank',
          'banking-institutions-icons/nubank.svg', 260, '18236120')
      `,
      [templateId],
    );
    await dataSource.query(
      `INSERT INTO "accounts" ("id", "user_id", "name", "color", "icon", "template_id") VALUES ($1, $2, 'Nubank', 'purple', 'landmark', $3)`,
      [existingAccountId, userId, templateId],
    );
    await dataSource.query(
      `INSERT INTO "accounts" ("id", "user_id", "name", "color", "icon", "template_id") VALUES ($1, $2, 'Conta Legada', 'green', 'wallet', NULL)`,
      [legacyNullAccountId, userId],
    );
    await dataSource.query(
      `INSERT INTO "accounts" ("id", "user_id", "name", "color", "icon", "template_id") VALUES ($1, $2, 'Conta Legada Inválida', '#ff00ff', 'legacy-invalid-icon', NULL)`,
      [invalidLegacyNullAccountId, userId],
    );

    await runMigration(qr => contractAccountsTemplateId.up(qr));

    const backfilledRows = await dataSource.query<
      Array<{
        account_id: string;
        template_id: string | null;
        template_type: string;
        owner_user_id: string;
        name: string;
        color_token: string | null;
        icon_key: string | null;
      }>
    >(
      `
        SELECT a."id" AS account_id, a."template_id", t."template_type", t."owner_user_id", t."name", t."color_token", t."icon_key"
        FROM "accounts" a
        INNER JOIN "account_templates" t ON t."id" = a."template_id"
        WHERE a."id" IN ($1, $2)
      `,
      [legacyNullAccountId, invalidLegacyNullAccountId],
    );
    expect(backfilledRows).toHaveLength(2);
    expect(backfilledRows).toEqual(
      expect.arrayContaining([
        {
          account_id: legacyNullAccountId,
          template_id: expect.any(String) as unknown,
          template_type: 'CUSTOM',
          owner_user_id: userId,
          name: 'Conta Legada',
          color_token: 'green',
          icon_key: 'wallet',
        },
        {
          account_id: invalidLegacyNullAccountId,
          template_id: expect.any(String) as unknown,
          template_type: 'CUSTOM',
          owner_user_id: userId,
          name: 'Conta Legada Inválida',
          color_token: null,
          icon_key: null,
        },
      ]),
    );
    await expect(
      dataSource.query(`SELECT "template_id" FROM "accounts" WHERE "id" = $1`, [existingAccountId]),
    ).resolves.toEqual([{ template_id: templateId }]);

    const columns = await loadColumns('accounts');
    expect(columns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ column_name: 'template_id', is_nullable: 'NO' }),
        expect.objectContaining({ column_name: 'color', is_nullable: 'YES' }),
        expect.objectContaining({ column_name: 'icon', is_nullable: 'YES' }),
      ]),
    );

    await expect(
      dataSource.query(`INSERT INTO "accounts" ("id", "user_id", "template_id") VALUES ($1, $2, NULL)`, [
        randomUUID(),
        userId,
      ]),
    ).rejects.toMatchObject({ driverError: { code: '23502' } });

    const v02AccountId = randomUUID();
    await dataSource.query(
      `INSERT INTO "accounts" ("id", "user_id", "color", "icon", "template_id") VALUES ($1, $2, 'blue', 'wallet', $3)`,
      [v02AccountId, userId, templateId],
    );
    await expect(
      dataSource.query(`SELECT "color", "icon", "template_id" FROM "accounts" WHERE "id" = $1`, [v02AccountId]),
    ).resolves.toEqual([{ color: 'blue', icon: 'wallet', template_id: templateId }]);

    const v03AccountId = randomUUID();
    await dataSource.query(`INSERT INTO "accounts" ("id", "user_id", "template_id") VALUES ($1, $2, $3)`, [
      v03AccountId,
      userId,
      templateId,
    ]);
    await expect(
      dataSource.query(`SELECT "color", "icon", "template_id" FROM "accounts" WHERE "id" = $1`, [v03AccountId]),
    ).resolves.toEqual([{ color: null, icon: null, template_id: templateId }]);

    await runMigration(qr => contractAccountsTemplateId.down(qr));
    expect(await loadColumns('accounts')).toEqual(
      expect.arrayContaining([expect.objectContaining({ column_name: 'template_id', is_nullable: 'YES' })]),
    );

    await runMigration(qr => contractAccountsTemplateId.up(qr));
    expect(await loadColumns('accounts')).toEqual(
      expect.arrayContaining([expect.objectContaining({ column_name: 'template_id', is_nullable: 'NO' })]),
    );
  });

  it('adds nullable users.last_changelog_seen_at compatible with v0.2.0 and v0.3.0 through up/down/up', async () => {
    const existingUserId = randomUUID();
    await dataSource.query(`INSERT INTO "users" ("id", "email") VALUES ($1, 'existing@example.com')`, [existingUserId]);

    await runMigration(qr => addUserLastChangelogSeenAt.up(qr));

    const columns = await loadColumns('users');
    expect(columns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          column_name: 'last_changelog_seen_at',
          is_nullable: 'YES',
          data_type: 'timestamp with time zone',
        }),
      ]),
    );

    await expect(
      dataSource.query(`SELECT "last_changelog_seen_at" FROM "users" WHERE "id" = $1`, [existingUserId]),
    ).resolves.toEqual([{ last_changelog_seen_at: null }]);

    const v02UserId = randomUUID();
    await dataSource.query(`INSERT INTO "users" ("id", "email") VALUES ($1, 'v02@example.com')`, [v02UserId]);
    await expect(
      dataSource.query(`SELECT "last_changelog_seen_at" FROM "users" WHERE "id" = $1`, [v02UserId]),
    ).resolves.toEqual([{ last_changelog_seen_at: null }]);

    const seenAt = new Date('2026-09-01T14:30:00.000Z');
    await dataSource.query(`UPDATE "users" SET "last_changelog_seen_at" = $1 WHERE "id" = $2`, [
      seenAt,
      existingUserId,
    ]);
    await expect(
      dataSource.query(`SELECT "last_changelog_seen_at" FROM "users" WHERE "id" = $1`, [existingUserId]),
    ).resolves.toEqual([{ last_changelog_seen_at: seenAt }]);

    await runMigration(qr => addUserLastChangelogSeenAt.down(qr));
    expect(await loadColumns('users')).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ column_name: 'last_changelog_seen_at' })]),
    );

    await runMigration(qr => addUserLastChangelogSeenAt.up(qr));
    expect(await loadColumns('users')).toEqual(
      expect.arrayContaining([expect.objectContaining({ column_name: 'last_changelog_seen_at', is_nullable: 'YES' })]),
    );
  });

  it('updates users.last_changelog_seen_at atomically and monotonically via UserRepository.markChangelogSeen without overwriting concurrent profile or avatar columns', async () => {
    await runMigration(qr => addUserLastChangelogSeenAt.up(qr));
    await dataSource.query(
      `ALTER TABLE "users" ADD COLUMN "first_name" varchar(255), ADD COLUMN "avatar_asset_id" uuid`,
    );

    const userId = randomUUID();
    const initialAvatarId = randomUUID();
    const updatedAvatarId = randomUUID();
    await dataSource.query(
      `INSERT INTO "users" ("id", "email", "first_name", "avatar_asset_id") VALUES ($1, 'atomic@example.com', 'Daniel', $2)`,
      [userId, initialAvatarId],
    );

    const userRepository = new UserRepository({} as unknown as Repository<UserOrmEntity>);
    const t0 = new Date('2026-09-01T14:25:00.000Z');
    const t1 = new Date('2026-09-01T14:30:00.000Z');
    const t2 = new Date('2026-09-01T14:35:00.000Z');
    const t3 = new Date('2026-09-01T14:40:00.000Z');
    const t4 = new Date('2026-09-01T14:45:00.000Z');

    // NULL -> T1
    await expect(userRepository.markChangelogSeen(userId, t1, { manager: dataSource.manager })).resolves.toEqual(t1);
    await expect(
      dataSource.query(`SELECT "last_changelog_seen_at" FROM "users" WHERE "id" = $1`, [userId]),
    ).resolves.toEqual([{ last_changelog_seen_at: t1 }]);

    // T0 < T1 must not regress last_changelog_seen_at
    await expect(userRepository.markChangelogSeen(userId, t0, { manager: dataSource.manager })).resolves.toEqual(t1);
    await expect(
      dataSource.query(`SELECT "last_changelog_seen_at" FROM "users" WHERE "id" = $1`, [userId]),
    ).resolves.toEqual([{ last_changelog_seen_at: t1 }]);

    // Concurrent/interleaved update to profile/avatar columns remains intact
    await dataSource.query(`UPDATE "users" SET "first_name" = 'Maria', "avatar_asset_id" = $1 WHERE "id" = $2`, [
      updatedAvatarId,
      userId,
    ]);
    await expect(userRepository.markChangelogSeen(userId, t2, { manager: dataSource.manager })).resolves.toEqual(t2);
    await expect(
      dataSource.query(
        `SELECT "first_name", "avatar_asset_id", "last_changelog_seen_at" FROM "users" WHERE "id" = $1`,
        [userId],
      ),
    ).resolves.toEqual([
      {
        first_name: 'Maria',
        avatar_asset_id: updatedAvatarId,
        last_changelog_seen_at: t2,
      },
    ]);

    // Concurrent calls converge monotonically to the highest timestamp
    await Promise.all([
      userRepository.markChangelogSeen(userId, t3, { manager: dataSource.manager }),
      userRepository.markChangelogSeen(userId, t4, { manager: dataSource.manager }),
    ]);
    await expect(
      dataSource.query(`SELECT "last_changelog_seen_at" FROM "users" WHERE "id" = $1`, [userId]),
    ).resolves.toEqual([{ last_changelog_seen_at: t4 }]);

    // Non-existent user returns null
    await expect(
      userRepository.markChangelogSeen(randomUUID(), t4, { manager: dataSource.manager }),
    ).resolves.toBeNull();
  });

  const runMigration = async (operation: (queryRunner: QueryRunner) => Promise<void>): Promise<void> => {
    const queryRunner = dataSource.createQueryRunner();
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
    dataSource.query<ColumnMetadataRow[]>(
      `
        SELECT column_name, is_nullable, column_default, data_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1
        ORDER BY ordinal_position
      `,
      [tableName],
    );
});
