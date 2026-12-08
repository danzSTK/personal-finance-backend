import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { AccountType, CategoryType, TransactionStatus, TransactionType, UserStatus } from '@/common/models/enums';
import { ENTITIES } from '@/config/entities';
import { AddUserTimezoneAndBudgets1789300000000 } from '@/database/migrations/1789300000000-AddUserTimezoneAndBudgets';
import { BudgetCategoryArchivedError, BudgetParentLimitExceededError } from '@/modules/budgets/application/errors';
import { CopyBudgetsUseCase } from '@/modules/budgets/application/use-cases/copy-budgets/copy-budgets.use-case';
import { CreateBudgetUseCase } from '@/modules/budgets/application/use-cases/create-budget/create-budget.use-case';
import { DeleteBudgetUseCase } from '@/modules/budgets/application/use-cases/delete-budget/delete-budget.use-case';
import { GetBudgetsOverviewUseCase } from '@/modules/budgets/application/use-cases/get-budgets-overview/get-budgets-overview.use-case';
import { UpdateBudgetUseCase } from '@/modules/budgets/application/use-cases/update-budget/update-budget.use-case';
import { BudgetCopySkipReason, BudgetPacingStatus, BudgetPeriodType } from '@/modules/budgets/domain/enums';
import { BudgetCategoryLifecycleAdapter } from '@/modules/budgets/infrastructure/adapters/budget-category-lifecycle.adapter';
import { BudgetOverviewQueryRepository } from '@/modules/budgets/infrastructure/persistence/budget-overview-query.repository';
import { BudgetRepository } from '@/modules/budgets/infrastructure/persistence/budget.repository';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';
import {
  CategoryHasBudgetsError,
  CategoryMergeBudgetConflictError,
  CategoryMergeBudgetLimitExceededError,
  CategoryMoveBudgetLimitExceededError,
} from '@/modules/categories/application/errors';
import { ArchiveCategoryUseCase } from '@/modules/categories/application/use-cases/archive-category/archive-category.use-case';
import { CreateCategoryUseCase } from '@/modules/categories/application/use-cases/create-category/create-category.use-case';
import { DeleteCategoryWithMergeUseCase } from '@/modules/categories/application/use-cases/delete-category-with-merge/delete-category-with-merge.use-case';
import { DeleteCategoryUseCase } from '@/modules/categories/application/use-cases/delete-category/delete-category.use-case';
import { UpdateCategoryUseCase } from '@/modules/categories/application/use-cases/update-category/update-category.use-case';
import { CategoryBudgetLockQueryAdapter } from '@/modules/categories/infrastructure/adapters/category-budget-lock-query.adapter';
import { CategoryRepository } from '@/modules/categories/infrastructure/persistence/category.repository';
import { CategoryOrmEntity } from '@/modules/categories/infrastructure/persistence/model/category.entity';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource, QueryRunner } from 'typeorm';

interface ColumnMetadataRow {
  column_name: string;
  is_nullable: 'YES' | 'NO';
  udt_name: string;
  character_maximum_length: number | null;
  column_default: string | null;
}

interface ConstraintRow {
  conname: string;
  contype: string;
  confdeltype: string;
  convalidated: boolean;
  definition: string;
}

interface IndexRow {
  indexname: string;
  indexdef: string;
}

interface ProcRow {
  proname: string;
}

interface TriggerRow {
  tgname: string;
}

interface CountRow {
  total: string;
}

describe('Budgets PostgreSQL 16 integration', () => {
  const fixedNow = new Date('2026-12-03T15:00:00.000Z'); // 2026-12-03 12:00 BRT

  let postgres: StartedPostgreSqlContainer | undefined;
  let dataSource: DataSource | undefined;

  let budgetRepository: BudgetRepository;
  let budgetOverviewQueryRepository: BudgetOverviewQueryRepository;
  let categoryRepository: CategoryRepository;

  let createBudgetUseCase: CreateBudgetUseCase;
  let updateBudgetUseCase: UpdateBudgetUseCase;
  let deleteBudgetUseCase: DeleteBudgetUseCase;
  let copyBudgetsUseCase: CopyBudgetsUseCase;
  let getBudgetsOverviewUseCase: GetBudgetsOverviewUseCase;

  let createCategoryUseCase: CreateCategoryUseCase;
  let updateCategoryUseCase: UpdateCategoryUseCase;
  let archiveCategoryUseCase: ArchiveCategoryUseCase;
  let deleteCategoryUseCase: DeleteCategoryUseCase;
  let deleteCategoryWithMergeUseCase: DeleteCategoryWithMergeUseCase;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('danfy_budgets_integration')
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

    budgetRepository = new BudgetRepository(dataSource.getRepository(BudgetOrmEntity));
    budgetOverviewQueryRepository = new BudgetOverviewQueryRepository(dataSource);
    categoryRepository = new CategoryRepository(dataSource.getRepository(CategoryOrmEntity));
    const categoryBudgetLockQueryAdapter = new CategoryBudgetLockQueryAdapter(categoryRepository);
    const budgetCategoryLifecycleAdapter = new BudgetCategoryLifecycleAdapter();

    createBudgetUseCase = new CreateBudgetUseCase(budgetRepository, categoryBudgetLockQueryAdapter, dataSource);
    updateBudgetUseCase = new UpdateBudgetUseCase(budgetRepository, categoryBudgetLockQueryAdapter, dataSource);
    deleteBudgetUseCase = new DeleteBudgetUseCase(budgetRepository, dataSource);
    copyBudgetsUseCase = new CopyBudgetsUseCase(budgetRepository, categoryBudgetLockQueryAdapter, dataSource);
    getBudgetsOverviewUseCase = new GetBudgetsOverviewUseCase(budgetOverviewQueryRepository);

    createCategoryUseCase = new CreateCategoryUseCase(categoryRepository, dataSource);
    updateCategoryUseCase = new UpdateCategoryUseCase(categoryRepository, dataSource, budgetCategoryLifecycleAdapter);
    archiveCategoryUseCase = new ArchiveCategoryUseCase(categoryRepository, dataSource);
    deleteCategoryUseCase = new DeleteCategoryUseCase(categoryRepository, dataSource, budgetCategoryLifecycleAdapter);
    deleteCategoryWithMergeUseCase = new DeleteCategoryWithMergeUseCase(
      categoryRepository,
      dataSource,
      budgetCategoryLifecycleAdapter,
    );
  });

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized) {
        await dataSource.destroy();
      }
    } finally {
      await postgres?.stop();
    }
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    await dataSource!.query(
      'TRUNCATE TABLE "budgets", "transactions", "categories", "accounts", "account_templates", "users" CASCADE',
    );
  });

  describe('Bloco A — DDL, Constraints, Triggers SQL Diretas e Rollback Seguro', () => {
    it('enforces users.timezone default/format, budgets DDL/constraints/indexes/triggers, and updated_at trigger', async () => {
      await assertBudgetsSchemaPresent();

      // Insert user without specifying timezone -> receives 'America/Sao_Paulo'
      const userId = await createUserFixture('ddl-tz');
      const userRows = await dataSource!.query<Array<{ timezone: string }>>(
        `SELECT "timezone" FROM "users" WHERE "id" = $1`,
        [userId],
      );
      expect(userRows).toEqual([{ timezone: 'America/Sao_Paulo' }]);

      // Invalid timezone (space / empty) fails CHK_users_timezone_format
      await expect(
        dataSource!.query(
          `INSERT INTO "users" ("id", "email", "status", "credential_version", "timezone") VALUES ($1, $2, $3, 1, $4)`,
          [randomUUID(), `bad-space-${randomUUID()}@example.com`, UserStatus.ACTIVE, 'America/Sao Paulo'],
        ),
      ).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'CHK_users_timezone_format' },
      });

      await expect(
        dataSource!.query(
          `INSERT INTO "users" ("id", "email", "status", "credential_version", "timezone") VALUES ($1, $2, $3, 1, $4)`,
          [randomUUID(), `bad-empty-${randomUUID()}@example.com`, UserStatus.ACTIVE, ''],
        ),
      ).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'CHK_users_timezone_format' },
      });

      // Invalid timezone on UPDATE also fails immediately even while CHK_users_timezone_format is NOT VALID
      await expect(
        dataSource!.query(`UPDATE "users" SET "timezone" = $1 WHERE "id" = $2`, ['America/Sao Paulo', userId]),
      ).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'CHK_users_timezone_format' },
      });

      const rootCategoryId = await insertCategoryFixture({
        userId,
        name: 'alimentacao',
        displayName: 'Alimentação',
      });
      const subCategoryWithoutParentBudgetId = await insertCategoryFixture({
        userId,
        parentId: rootCategoryId,
        name: 'mercado',
        displayName: 'Mercado',
      });

      // CHK_budgets_year_month rejects 0000-01 and 2026-13
      await expect(
        dataSource!.query(
          `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '0000-01', 10000)`,
          [userId, rootCategoryId],
        ),
      ).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'CHK_budgets_year_month' },
      });

      await expect(
        dataSource!.query(
          `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-13', 10000)`,
          [userId, rootCategoryId],
        ),
      ).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'CHK_budgets_year_month' },
      });

      // CHK_budgets_limit_cents rejects 0 and -1 (using subcategory without parent budget so trigger allows reaching CHECK)
      await expect(
        dataSource!.query(
          `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 0)`,
          [userId, rootCategoryId],
        ),
      ).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'CHK_budgets_limit_cents' },
      });

      await expect(
        dataSource!.query(
          `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', -1)`,
          [userId, subCategoryWithoutParentBudgetId],
        ),
      ).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'CHK_budgets_limit_cents' },
      });

      // Valid insert + UQ_budgets_user_category_month + trg_budgets_updated_at
      const inserted = await dataSource!.query<Array<{ id: string; created_at: Date; updated_at: Date }>>(
        `
          INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents", "created_at", "updated_at")
          VALUES ($1, $2, '2026-12', 50000, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')
          RETURNING "id", "created_at", "updated_at"
        `,
        [userId, rootCategoryId],
      );

      await expect(
        dataSource!.query(
          `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 60000)`,
          [userId, rootCategoryId],
        ),
      ).rejects.toMatchObject({
        driverError: { code: '23505', constraint: 'UQ_budgets_user_category_month' },
      });

      await dataSource!.query(`UPDATE "budgets" SET "limit_cents" = 55000 WHERE "id" = $1`, [inserted[0].id]);
      const updated = await dataSource!.query<Array<{ updated_at: Date }>>(
        `SELECT "updated_at" FROM "budgets" WHERE "id" = $1`,
        [inserted[0].id],
      );
      expect(updated[0].updated_at.getTime()).toBeGreaterThan(inserted[0].updated_at.getTime());
    });

    it('blocks direct category delete with 23503 (FK_budgets_category NO ACTION) while allowing cascade delete from users', async () => {
      const userId = await createUserFixture('fk-cascade');
      const categoryId = await insertCategoryFixture({
        userId,
        name: 'alimentacao',
        displayName: 'Alimentação',
      });
      await dataSource!.query(
        `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 50000)`,
        [userId, categoryId],
      );

      await expect(dataSource!.query(`DELETE FROM "categories" WHERE "id" = $1`, [categoryId])).rejects.toMatchObject({
        driverError: {
          code: '23503',
          constraint: 'FK_budgets_category',
        },
      });

      await dataSource!.query(`DELETE FROM "users" WHERE "id" = $1`, [userId]);

      const remainingUsers = await dataSource!.query<CountRow[]>(
        `SELECT COUNT(*)::text AS total FROM "users" WHERE "id" = $1`,
        [userId],
      );
      const remainingBudgets = await dataSource!.query<CountRow[]>(
        `SELECT COUNT(*)::text AS total FROM "budgets" WHERE "user_id" = $1`,
        [userId],
      );
      expect(remainingUsers).toEqual([{ total: '0' }]);
      expect(remainingBudgets).toEqual([{ total: '0' }]);
    });

    it('enforces trg_budgets_validate_integrity on direct SQL inserts/updates and allows DELETE on archived category', async () => {
      const userId = await createUserFixture('budget-trg-owner');
      const otherUserId = await createUserFixture('budget-trg-other');

      const otherUserCatId = await insertCategoryFixture({
        userId: otherUserId,
        name: 'terceiro',
        displayName: 'Terceiro',
      });
      const incomeCatId = await insertCategoryFixture({
        userId,
        name: 'salario',
        displayName: 'Salário',
        type: CategoryType.INCOME,
      });
      const investmentCatId = await insertCategoryFixture({
        userId,
        name: 'acoes',
        displayName: 'Ações',
        type: CategoryType.INVESTMENT,
      });
      const transferCatId = await insertCategoryFixture({
        userId,
        name: 'transferencia',
        displayName: 'Transferência',
        type: CategoryType.TRANSFER,
        isSystem: true,
      });
      const systemExpenseCatId = await insertCategoryFixture({
        userId,
        name: 'sistema-exp',
        displayName: 'Sistema Exp',
        type: CategoryType.EXPENSE,
        isSystem: true,
      });
      const archivedCatId = await insertCategoryFixture({
        userId,
        name: 'arquivada',
        displayName: 'Arquivada',
        isArchived: true,
      });

      const rootId = await insertCategoryFixture({
        userId,
        name: 'alimentacao',
        displayName: 'Alimentação',
      });
      const childAId = await insertCategoryFixture({
        userId,
        parentId: rootId,
        name: 'mercado',
        displayName: 'Mercado',
      });
      const childBId = await insertCategoryFixture({
        userId,
        parentId: rootId,
        name: 'energeticos',
        displayName: 'Energéticos',
      });

      // Cross-tenant category rejected
      await expect(
        dataSource!.query(
          `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 10000)`,
          [userId, otherUserCatId],
        ),
      ).rejects.toThrow(/Budget category must belong to the same user/i);

      // INCOME / INVESTMENT / TRANSFER / is_system rejected
      for (const ineligibleCatId of [incomeCatId, investmentCatId, transferCatId, systemExpenseCatId]) {
        await expect(
          dataSource!.query(
            `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 10000)`,
            [userId, ineligibleCatId],
          ),
        ).rejects.toThrow(/Budgets are only allowed for user-managed EXPENSE categories/i);
      }

      // Archived category rejected on INSERT
      await expect(
        dataSource!.query(
          `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 10000)`,
          [userId, archivedCatId],
        ),
      ).rejects.toThrow(/Cannot create or update a budget for an archived category/i);

      // Hierarchy checks: parent = 50000, childA = 30000
      const [parentBudget] = await dataSource!.query<Array<{ id: string }>>(
        `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 50000) RETURNING "id"`,
        [userId, rootId],
      );
      const [childABudget] = await dataSource!.query<Array<{ id: string }>>(
        `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 30000) RETURNING "id"`,
        [userId, childAId],
      );

      // Insert childB = 25000 (30000 + 25000 > 50000) -> rejected
      await expect(
        dataSource!.query(
          `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 25000)`,
          [userId, childBId],
        ),
      ).rejects.toThrow(/Sum of subcategory budgets .* exceeds parent budget limit/i);

      // Increase childA to 55000 -> rejected
      await expect(
        dataSource!.query(`UPDATE "budgets" SET "limit_cents" = 55000 WHERE "id" = $1`, [childABudget.id]),
      ).rejects.toThrow(/Sum of subcategory budgets .* exceeds parent budget limit/i);

      // Reduce parent below childA (30000) -> rejected
      await expect(
        dataSource!.query(`UPDATE "budgets" SET "limit_cents" = 20000 WHERE "id" = $1`, [parentBudget.id]),
      ).rejects.toThrow(/Parent budget limit .* cannot be lower than sum of subcategory budgets/i);

      // Insert root below existing children in another month (2027-02): childA = 30000 first, then root = 20000 -> rejected
      await dataSource!.query(
        `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2027-02', 30000)`,
        [userId, childAId],
      );
      await expect(
        dataSource!.query(
          `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2027-02', 20000)`,
          [userId, rootId],
        ),
      ).rejects.toThrow(/Parent budget limit .* cannot be lower than sum of subcategory budgets/i);

      // DELETE on archived category budget works cleanly
      const activeForArchiveId = await insertCategoryFixture({
        userId,
        name: 'para-arquivar',
        displayName: 'Para Arquivar',
      });
      const [archivableBudget] = await dataSource!.query<Array<{ id: string }>>(
        `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 10000) RETURNING "id"`,
        [userId, activeForArchiveId],
      );
      await dataSource!.query(`UPDATE "categories" SET "is_archived" = true, "archived_at" = NOW() WHERE "id" = $1`, [
        activeForArchiveId,
      ]);
      await dataSource!.query(`DELETE FROM "budgets" WHERE "id" = $1`, [archivableBudget.id]);
      const deletedCount = await dataSource!.query<CountRow[]>(
        `SELECT COUNT(*)::text AS total FROM "budgets" WHERE "id" = $1`,
        [archivableBudget.id],
      );
      expect(deletedCount).toEqual([{ total: '0' }]);
    });

    it('enforces trg_categories_validate_budget_integrity on direct SQL category updates', async () => {
      const userId = await createUserFixture('cat-trg');

      const rootWithBudgetId = await insertCategoryFixture({
        userId,
        name: 'alimentacao',
        displayName: 'Alimentação',
      });
      const existingSubId = await insertCategoryFixture({
        userId,
        parentId: rootWithBudgetId,
        name: 'mercado',
        displayName: 'Mercado',
      });
      const movableCatId = await insertCategoryFixture({
        userId,
        name: 'delivery',
        displayName: 'Delivery',
      });

      await dataSource!.query(
        `
          INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents")
          VALUES
            ($1, $2, '2026-12', 50000),
            ($1, $3, '2026-12', 35000),
            ($1, $4, '2026-12', 20000)
        `,
        [userId, rootWithBudgetId, existingSubId, movableCatId],
      );

      // Reject changing type of budgeted category to INCOME
      await expect(
        dataSource!.query(`UPDATE "categories" SET "type" = 'INCOME' WHERE "id" = $1`, [movableCatId]),
      ).rejects.toThrow(/Cannot change user_id, type or is_system of a category that has budgets/i);

      // Reject setting is_system = true on budgeted category
      await expect(
        dataSource!.query(`UPDATE "categories" SET "is_system" = true WHERE "id" = $1`, [movableCatId]),
      ).rejects.toThrow(/Cannot change user_id, type or is_system of a category that has budgets/i);

      // Reject moving movableCatId (20000) under rootWithBudgetId (50000, existingSub 35000 -> 55000 > 50000)
      await expect(
        dataSource!.query(`UPDATE "categories" SET "parent_id" = $1 WHERE "id" = $2`, [rootWithBudgetId, movableCatId]),
      ).rejects.toThrow(/Moving category under parent exceeds parent budget limit in 2026-12 \(55000 > 50000\)/i);
    });

    it('blocks migration.down() when budgets rows exist and runs down() -> up() cleanly when budgets is empty', async () => {
      const migration = new AddUserTimezoneAndBudgets1789300000000();

      const userId = await createUserFixture('down-gate');
      const categoryId = await insertCategoryFixture({
        userId,
        name: 'alimentacao',
        displayName: 'Alimentação',
      });
      const [budgetRow] = await dataSource!.query<Array<{ id: string }>>(
        `INSERT INTO "budgets" ("user_id", "category_id", "year_month", "limit_cents") VALUES ($1, $2, '2026-12', 50000) RETURNING "id"`,
        [userId, categoryId],
      );

      const gateRunner = dataSource!.createQueryRunner();
      await gateRunner.connect();
      try {
        await expect(migration.down(gateRunner)).rejects.toThrow(
          /Cannot revert AddUserTimezoneAndBudgets1789300000000 while 1 budget row\(s\) exist/i,
        );
      } finally {
        await gateRunner.release();
      }

      await assertBudgetsSchemaPresent();

      // Empty budgets -> down() succeeds, then up() restores everything cleanly
      await dataSource!.query(`DELETE FROM "budgets" WHERE "id" = $1`, [budgetRow.id]);

      let rolledBack = false;
      try {
        await runMigration(queryRunner => migration.down(queryRunner));
        rolledBack = true;

        const budgetTable = await dataSource!.query<Array<{ exists: string | null }>>(
          `SELECT to_regclass('public.budgets')::text AS exists`,
        );
        expect(budgetTable).toEqual([{ exists: null }]);

        const userTimezoneColumn = await dataSource!.query<ColumnMetadataRow[]>(
          `
            SELECT column_name, is_nullable, udt_name, character_maximum_length, column_default
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'timezone'
          `,
        );
        expect(userTimezoneColumn).toHaveLength(0);

        const procs = await dataSource!.query<ProcRow[]>(
          `SELECT proname FROM pg_proc WHERE proname IN ('validate_budget_integrity', 'validate_category_budget_integrity')`,
        );
        expect(procs).toHaveLength(0);

        const triggers = await dataSource!.query<TriggerRow[]>(
          `
            SELECT tgname
            FROM pg_trigger
            WHERE tgname IN ('trg_budgets_updated_at', 'trg_budgets_validate_integrity', 'trg_categories_validate_budget_integrity')
              AND NOT tgisinternal
          `,
        );
        expect(triggers).toHaveLength(0);
      } finally {
        if (rolledBack) {
          await runMigration(queryRunner => migration.up(queryRunner));
        }
      }

      await assertBudgetsSchemaPresent();
    });

    it('creates CHK_users_timezone_format as NOT VALID, enforces it on new writes immediately, and allows VALIDATE CONSTRAINT in a later transaction', async () => {
      const migration = new AddUserTimezoneAndBudgets1789300000000();

      const beforeValidation = await loadConstraints('public.users');
      expect(beforeValidation.find(row => row.conname === 'CHK_users_timezone_format')).toMatchObject({
        contype: 'c',
        convalidated: false,
      });

      const userId = await createUserFixture('validate-tz');
      await expect(
        dataSource!.query(
          `INSERT INTO "users" ("id", "email", "status", "credential_version", "timezone") VALUES ($1, $2, $3, 1, $4)`,
          [randomUUID(), `invalid-tz-insert-${randomUUID()}@example.com`, UserStatus.ACTIVE, 'Invalid Timezone'],
        ),
      ).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'CHK_users_timezone_format' },
      });

      await expect(
        dataSource!.query(`UPDATE "users" SET "timezone" = $1 WHERE "id" = $2`, [
          'Invalid/Timezone/Extra/Part',
          userId,
        ]),
      ).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'CHK_users_timezone_format' },
      });

      try {
        await dataSource!.transaction(async manager => {
          await manager.query(`ALTER TABLE "users" VALIDATE CONSTRAINT "CHK_users_timezone_format"`);
        });

        const afterValidation = await loadConstraints('public.users');
        expect(afterValidation.find(row => row.conname === 'CHK_users_timezone_format')).toMatchObject({
          contype: 'c',
          convalidated: true,
        });
      } finally {
        await runMigration(queryRunner => migration.down(queryRunner));
        await runMigration(queryRunner => migration.up(queryRunner));
      }

      await assertBudgetsSchemaPresent();
    });
  });

  describe('Bloco B — Fluxos Reais de Use Cases + SQL Analítico (Safe-to-Spend, PAST, FUTURE, Copy, Lifecycle)', () => {
    it('executes the complete 6-step Safe-to-Spend invariance scenario plus CREDIT_CARD and archived subcategory aggregation', async () => {
      const userId = await createUserFixture('safe-to-spend');

      const bankAccountId = await createAccountFixture({
        userId,
        accountType: AccountType.BANK,
        name: 'Conta Corrente',
        initialBalanceCents: 150000,
        includeInTotal: true,
        isArchived: false,
        isDefault: true,
      });
      const investmentAccountId = await createAccountFixture({
        userId,
        accountType: AccountType.INVESTMENT,
        name: 'Reserva CDB',
        initialBalanceCents: 20000,
        includeInTotal: true,
        isArchived: false,
        isDefault: false,
      });
      const creditCardAccountId = await createAccountFixture({
        userId,
        accountType: AccountType.CREDIT_CARD,
        name: 'Cartão Principal',
        initialBalanceCents: 0,
        includeInTotal: true,
        isArchived: false,
        isDefault: false,
      });
      // Must NOT be counted in operationalBalanceCents
      await createAccountFixture({
        userId,
        accountType: AccountType.BANK,
        name: 'Conta Oculta',
        initialBalanceCents: 500000,
        includeInTotal: false,
        isArchived: false,
        isDefault: false,
      });
      // Archived account must NOT be counted
      await createAccountFixture({
        userId,
        accountType: AccountType.BANK,
        name: 'Conta Arquivada',
        initialBalanceCents: 300000,
        includeInTotal: true,
        isArchived: true,
        isDefault: false,
      });

      const alimentacao = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const energeticos = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Energéticos',
      });
      const mercado = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Mercado',
      });
      const padariaAntiga = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Padaria Antiga',
      });
      await archiveCategoryUseCase.execute({ userId, categoryId: padariaAntiga.id });

      const lazer = await createCategoryUseCase.execute({
        userId,
        displayName: 'Lazer',
        type: CategoryType.EXPENSE,
      });
      const internet = await createCategoryUseCase.execute({
        userId,
        displayName: 'Internet',
        type: CategoryType.EXPENSE,
      });
      const salario = await createCategoryUseCase.execute({
        userId,
        displayName: 'Salário',
        type: CategoryType.INCOME,
      });
      const transferCategoryId = await insertCategoryFixture({
        userId,
        name: 'transferencia',
        displayName: 'Transferência',
        type: CategoryType.TRANSFER,
        isSystem: true,
      });

      await createBudgetUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        yearMonth: '2026-12',
        limitCents: 50000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: energeticos.id,
        yearMonth: '2026-12',
        limitCents: 5000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: lazer.id,
        yearMonth: '2026-12',
        limitCents: 20000,
      });

      const internetTxId = await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: internet.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.PENDING,
        amountCents: 12000,
        date: '2026-12-03',
      });
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: salario.id,
        type: TransactionType.INCOME,
        status: TransactionStatus.PENDING,
        amountCents: 40000,
        date: '2026-12-03',
      });
      // Soft-deleted transaction must be ignored everywhere
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: alimentacao.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 99999,
        date: '2026-12-03',
        deletedAt: new Date('2026-12-03T10:00:00.000Z'),
      });

      // Step 1: initial state
      const step1 = await getBudgetsOverviewUseCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        now: fixedNow,
      });
      expect(step1.summary).toEqual({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
        operationalBalanceCents: 150000,
        reserveBalanceCents: 20000,
        totalBudgetedCents: 70000,
        pendingExpensesCents: 12000,
        unspentBudgetsCents: 70000,
        committedTotalCents: 82000,
        safeToSpendCents: 68000,
        pendingIncomeCents: 40000,
        projectedSafeToSpendCents: 108000,
      });

      // Step 2: EFFECTIVE 10000 in Alimentação > Mercado (unbudgeted subcategory)
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: mercado.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 10000,
        date: '2026-12-03',
      });

      const step2 = await getBudgetsOverviewUseCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        now: fixedNow,
      });
      expect(step2.summary).toMatchObject({
        operationalBalanceCents: 140000,
        unspentBudgetsCents: 60000,
        committedTotalCents: 72000,
        safeToSpendCents: 68000,
      });
      const alimentacaoStep2 = step2.items.find(item => item.categoryId === alimentacao.id);
      expect(alimentacaoStep2?.spentEffectiveCents).toBe(10000);
      expect(alimentacaoStep2?.subcategoriesAllocatedCents).toBe(5000);
      expect(alimentacaoStep2?.subcategoriesUnallocatedCents).toBe(45000);

      // Step 3: confirm Internet PENDING -> EFFECTIVE (12000)
      await dataSource!.query(
        `UPDATE "transactions" SET "status" = 'EFFECTIVE', "effective_at" = NOW() WHERE "id" = $1`,
        [internetTxId],
      );

      const step3 = await getBudgetsOverviewUseCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        now: fixedNow,
      });
      expect(step3.summary).toMatchObject({
        operationalBalanceCents: 128000,
        pendingExpensesCents: 0,
        unspentBudgetsCents: 60000,
        committedTotalCents: 60000,
        safeToSpendCents: 68000,
      });

      // Step 4: PENDING 8000 in Lazer (zero double counting)
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: lazer.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.PENDING,
        amountCents: 8000,
        date: '2026-12-03',
      });

      const step4 = await getBudgetsOverviewUseCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        now: fixedNow,
      });
      expect(step4.summary).toMatchObject({
        operationalBalanceCents: 128000,
        pendingExpensesCents: 8000,
        unspentBudgetsCents: 52000,
        committedTotalCents: 60000,
        safeToSpendCents: 68000,
      });

      // Step 5: EFFECTIVE +15000 in Lazer (total 23000 > 20000 -> exceeds by 3000)
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: lazer.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 15000,
        date: '2026-12-03',
      });

      const step5 = await getBudgetsOverviewUseCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        now: fixedNow,
      });
      expect(step5.summary).toMatchObject({
        operationalBalanceCents: 113000,
        pendingExpensesCents: 8000,
        unspentBudgetsCents: 40000,
        committedTotalCents: 48000,
        safeToSpendCents: 65000,
      });
      const lazerStep5 = step5.items.find(item => item.categoryId === lazer.id);
      expect(lazerStep5?.status).toBe(BudgetPacingStatus.EXCEEDED);
      expect(lazerStep5?.exceededCents).toBe(3000);
      expect(lazerStep5?.remainingCents).toBe(0);

      // Step 6: TRANSFER EFFECTIVE 20000 from BANK to INVESTMENT
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        destinationAccountId: investmentAccountId,
        categoryId: transferCategoryId,
        type: TransactionType.TRANSFER,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 20000,
        date: '2026-12-03',
      });

      const step6 = await getBudgetsOverviewUseCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        now: fixedNow,
      });
      expect(step6.summary).toMatchObject({
        operationalBalanceCents: 93000,
        reserveBalanceCents: 40000,
        committedTotalCents: 48000,
        safeToSpendCents: 45000,
      });

      // CREDIT_CARD expense consumes category budget without changing operationalBalanceCents
      await insertTransactionFixture({
        userId,
        accountId: creditCardAccountId,
        categoryId: energeticos.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 3000,
        date: '2026-12-03',
      });

      // Archived subcategory expense aggregates into budgeted parent
      await insertTransactionFixture({
        userId,
        accountId: creditCardAccountId,
        categoryId: padariaAntiga.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 2000,
        date: '2026-12-03',
      });

      const stepExtra = await getBudgetsOverviewUseCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        now: fixedNow,
      });
      expect(stepExtra.summary).toMatchObject({
        operationalBalanceCents: 93000,
        reserveBalanceCents: 40000,
      });
      const alimentacaoExtra = stepExtra.items.find(item => item.categoryId === alimentacao.id);
      expect(alimentacaoExtra?.spentEffectiveCents).toBe(15000); // 10000 Mercado + 3000 Energéticos + 2000 Padaria Antiga
      expect(alimentacaoExtra?.consumedTotalCents).toBe(15000);
      expect(alimentacaoExtra?.subcategories[0]?.consumedTotalCents).toBe(3000);
    });

    it('computes PAST and FUTURE summaries accurately against PostgreSQL without leaking overdue PENDING into FUTURE', async () => {
      const userId = await createUserFixture('past-future');
      const bankAccountId = await createAccountFixture({
        userId,
        accountType: AccountType.BANK,
        name: 'Conta Principal',
        initialBalanceCents: 100000,
        includeInTotal: true,
        isArchived: false,
        isDefault: true,
      });

      const alimentacao = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const energeticos = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Energéticos',
      });
      const lazer = await createCategoryUseCase.execute({
        userId,
        displayName: 'Lazer',
        type: CategoryType.EXPENSE,
      });
      const moradia = await createCategoryUseCase.execute({
        userId,
        displayName: 'Moradia',
        type: CategoryType.EXPENSE,
      });
      const salario = await createCategoryUseCase.execute({
        userId,
        displayName: 'Salário',
        type: CategoryType.INCOME,
      });

      // PAST (2026-11): Alimentação=50000, Energéticos=5000, Lazer=20000
      await createBudgetUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        yearMonth: '2026-11',
        limitCents: 50000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: energeticos.id,
        yearMonth: '2026-11',
        limitCents: 5000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: lazer.id,
        yearMonth: '2026-11',
        limitCents: 20000,
      });

      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: alimentacao.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 33000,
        date: '2026-11-10',
      });
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: energeticos.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 6000,
        date: '2026-11-15',
      });
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: energeticos.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.PENDING,
        amountCents: 1000,
        date: '2026-11-28',
      });
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: lazer.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 25000,
        date: '2026-11-20',
      });

      const pastOverview = await getBudgetsOverviewUseCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        yearMonth: '2026-11',
        now: fixedNow,
      });

      expect(pastOverview.periodType).toBe(BudgetPeriodType.PAST);
      expect(pastOverview.items.every(item => item.dailyAllowanceCents === null)).toBe(true);
      expect(pastOverview.summary).toEqual({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST,
        totalBudgetedCents: 70000,
        totalSpentEffectiveCents: 64000,
        totalCommittedPendingCents: 1000,
        totalConsumedCents: 65000,
        totalRemainingCents: 10000,
        totalExceededCents: 5000,
        netVarianceCents: 5000,
        budgetsCount: 3,
        exceededBudgetsCount: 2, // Energéticos (7000 > 5000) + Lazer (25000 > 20000)
      });

      // FUTURE (2027-01): Alimentação=50000, Lazer=20000
      await createBudgetUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        yearMonth: '2027-01',
        limitCents: 50000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: lazer.id,
        yearMonth: '2027-01',
        limitCents: 20000,
      });

      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: alimentacao.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.PENDING,
        amountCents: 8000,
        date: '2027-01-10',
      });
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: moradia.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.PENDING,
        amountCents: 12000,
        date: '2027-01-15',
      });
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: salario.id,
        type: TransactionType.INCOME,
        status: TransactionStatus.PENDING,
        amountCents: 350000,
        date: '2027-01-05',
      });
      // Overdue PENDING from current month MUST NOT leak into 2027-01 FUTURE
      await insertTransactionFixture({
        userId,
        accountId: bankAccountId,
        categoryId: moradia.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.PENDING,
        amountCents: 9000,
        date: '2026-12-03',
      });

      const futureOverview = await getBudgetsOverviewUseCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        yearMonth: '2027-01',
        now: fixedNow,
      });

      expect(futureOverview.periodType).toBe(BudgetPeriodType.FUTURE);
      expect(futureOverview.items.every(item => item.dailyAllowanceCents === null)).toBe(true);
      expect(futureOverview.summary).toEqual({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_FUTURE,
        totalBudgetedCents: 70000,
        unspentBudgetsCents: 62000, // 70000 - 8000
        pendingExpensesCents: 20000, // 8000 + 12000 (excludes 9000 overdue from 2026-12)
        plannedOutflowCents: 82000,
        pendingIncomeCents: 350000,
        plannedBalanceCents: 268000,
      });
    });

    it('copies budgets idempotently (roots before children, skipping archived, existing, and hierarchy conflicts)', async () => {
      const userId = await createUserFixture('copy-real');

      const alimentacao = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const mercado = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Mercado',
      });
      const delivery = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Delivery',
      });
      const lazer = await createCategoryUseCase.execute({
        userId,
        displayName: 'Lazer',
        type: CategoryType.EXPENSE,
      });
      const assinaturas = await createCategoryUseCase.execute({
        userId,
        displayName: 'Assinaturas',
        type: CategoryType.EXPENSE,
      });
      const moradia = await createCategoryUseCase.execute({
        userId,
        displayName: 'Moradia',
        type: CategoryType.EXPENSE,
      });
      const aluguel = await createCategoryUseCase.execute({
        userId,
        parentId: moradia.id,
        displayName: 'Aluguel',
      });
      const saude = await createCategoryUseCase.execute({
        userId,
        displayName: 'Saúde',
        type: CategoryType.EXPENSE,
      });
      const farmacia = await createCategoryUseCase.execute({
        userId,
        parentId: saude.id,
        displayName: 'Farmácia',
      });

      // Source 2026-12 budgets (7 items: Alimentação, Mercado, Lazer, Assinaturas, Moradia, Saúde, Farmácia)
      await createBudgetUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        yearMonth: '2026-12',
        limitCents: 50000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: mercado.id,
        yearMonth: '2026-12',
        limitCents: 25000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: lazer.id,
        yearMonth: '2026-12',
        limitCents: 20000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: assinaturas.id,
        yearMonth: '2026-12',
        limitCents: 15000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: moradia.id,
        yearMonth: '2026-12',
        limitCents: 30000,
      });
      await createBudgetUseCase.execute({ userId, categoryId: saude.id, yearMonth: '2026-12', limitCents: 40000 });
      await createBudgetUseCase.execute({ userId, categoryId: farmacia.id, yearMonth: '2026-12', limitCents: 10000 });

      // Archive Assinaturas after creating source budget
      await archiveCategoryUseCase.execute({ userId, categoryId: assinaturas.id });

      // Pre-existing in target 2027-01:
      // - Lazer = 25000 (ALREADY_EXISTS)
      // - Delivery = 30000 (Alimentação=50000 copies ok, then Mercado=25000 exceeds 50000 -> PARENT_LIMIT_EXCEEDED)
      // - Aluguel = 40000 (Moradia=30000 < 40000 -> LIMIT_BELOW_SUBCATEGORIES_SUM)
      await createBudgetUseCase.execute({ userId, categoryId: lazer.id, yearMonth: '2027-01', limitCents: 25000 });
      await createBudgetUseCase.execute({ userId, categoryId: delivery.id, yearMonth: '2027-01', limitCents: 30000 });
      await createBudgetUseCase.execute({ userId, categoryId: aluguel.id, yearMonth: '2027-01', limitCents: 40000 });

      const firstCopy = await copyBudgetsUseCase.execute({
        userId,
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
      });

      expect(firstCopy.copiedCount).toBe(3); // Alimentação, Saúde, Farmácia
      expect(firstCopy.copied.map(item => item.categoryId)).toEqual(
        expect.arrayContaining([alimentacao.id, saude.id, farmacia.id]),
      );
      expect(firstCopy.skippedCount).toBe(4);
      expect(firstCopy.skippedExistingCount).toBe(1); // Lazer
      expect(firstCopy.skippedArchivedCount).toBe(1); // Assinaturas
      expect(firstCopy.skippedConflictCount).toBe(2); // Mercado (PARENT_LIMIT_EXCEEDED) + Moradia (LIMIT_BELOW_SUBCATEGORIES_SUM)

      expect(firstCopy.skipped).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ categoryId: lazer.id, reason: BudgetCopySkipReason.ALREADY_EXISTS }),
          expect.objectContaining({ categoryId: assinaturas.id, reason: BudgetCopySkipReason.ARCHIVED_CATEGORY }),
          expect.objectContaining({ categoryId: mercado.id, reason: BudgetCopySkipReason.PARENT_LIMIT_EXCEEDED }),
          expect.objectContaining({
            categoryId: moradia.id,
            reason: BudgetCopySkipReason.LIMIT_BELOW_SUBCATEGORIES_SUM,
          }),
        ]),
      );

      // Source remains intact
      const sourceAfterCopy = await budgetRepository.listByUserAndMonth(userId, '2026-12');
      expect(sourceAfterCopy).toHaveLength(7);

      // Second consecutive copy is 100% idempotent
      const secondCopy = await copyBudgetsUseCase.execute({
        userId,
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
      });
      expect(secondCopy.copiedCount).toBe(0);
      expect(secondCopy.copied).toEqual([]);
      expect(secondCopy.skippedCount).toBe(7);
      expect(secondCopy.skippedExistingCount).toBe(4);
      expect(secondCopy.skippedArchivedCount).toBe(1);
      expect(secondCopy.skippedConflictCount).toBe(2);
    });

    it('enforces integrated category lifecycle (archive, delete, delete-with-merge Cases A/B/C/siblings, and UpdateCategory parentId)', async () => {
      const userId = await createUserFixture('lifecycle');
      const accountId = await createAccountFixture({
        userId,
        accountType: AccountType.BANK,
        name: 'Conta Lifecycle',
        initialBalanceCents: 0,
        includeInTotal: true,
        isArchived: false,
        isDefault: true,
      });

      const alimentacao = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const subA = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Mercado',
      });
      const subB = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Padaria',
      });
      const otherRoot = await createCategoryUseCase.execute({
        userId,
        displayName: 'Outros Gastos',
        type: CategoryType.EXPENSE,
      });

      // 1. Archive category with budget -> allowed; POST/PATCH blocked; DELETE allowed
      const archivableCat = await createCategoryUseCase.execute({
        userId,
        displayName: 'Arquivável',
        type: CategoryType.EXPENSE,
      });
      const archivableBudget = await createBudgetUseCase.execute({
        userId,
        categoryId: archivableCat.id,
        yearMonth: '2026-12',
        limitCents: 10000,
      });
      await archiveCategoryUseCase.execute({ userId, categoryId: archivableCat.id });

      await expect(
        createBudgetUseCase.execute({
          userId,
          categoryId: archivableCat.id,
          yearMonth: '2027-01',
          limitCents: 10000,
        }),
      ).rejects.toBeInstanceOf(BudgetCategoryArchivedError);

      await expect(
        updateBudgetUseCase.execute({
          userId,
          budgetId: archivableBudget.id,
          limitCents: 12000,
        }),
      ).rejects.toBeInstanceOf(BudgetCategoryArchivedError);

      // 2. DeleteCategoryUseCase blocked while budget exists, then allowed after DeleteBudgetUseCase
      await expect(deleteCategoryUseCase.execute({ userId, categoryId: archivableCat.id })).rejects.toBeInstanceOf(
        CategoryHasBudgetsError,
      );
      await deleteBudgetUseCase.execute({ userId, budgetId: archivableBudget.id });
      await deleteCategoryUseCase.execute({ userId, categoryId: archivableCat.id });

      // 3. DeleteCategoryWithMergeUseCase:
      // Setup: Alimentação=50000 (2026-12), subA=30000 (2026-12), subB=15000 (2026-12), otherRoot=25000 (2026-12)
      await createBudgetUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        yearMonth: '2026-12',
        limitCents: 50000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: subA.id,
        yearMonth: '2026-12',
        limitCents: 30000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: subB.id,
        yearMonth: '2026-12',
        limitCents: 15000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: otherRoot.id,
        yearMonth: '2026-12',
        limitCents: 25000,
      });

      // Caso C: both source (otherRoot) and target (subA) have budget in 2026-12 -> CategoryMergeBudgetConflictError
      await expect(
        deleteCategoryWithMergeUseCase.execute({
          userId,
          categoryId: otherRoot.id,
          targetCategoryId: subA.id,
        }),
      ).rejects.toBeInstanceOf(CategoryMergeBudgetConflictError);

      // Caso A: target is subA (no budget in 2027-03), parent Alimentação=50000 in 2027-03 with subB=30000 in 2027-03,
      // sourceCaseA only has 25000 in 2027-03 -> 30000 + 25000 = 55000 > 50000 -> CategoryMergeBudgetLimitExceededError
      const sourceCaseA = await createCategoryUseCase.execute({
        userId,
        displayName: 'Despesa Isolada Caso A',
        type: CategoryType.EXPENSE,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        yearMonth: '2027-03',
        limitCents: 50000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: subB.id,
        yearMonth: '2027-03',
        limitCents: 30000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: sourceCaseA.id,
        yearMonth: '2027-03',
        limitCents: 25000,
      });

      await expect(
        deleteCategoryWithMergeUseCase.execute({
          userId,
          categoryId: sourceCaseA.id,
          targetCategoryId: subA.id,
        }),
      ).rejects.toBeInstanceOf(CategoryMergeBudgetLimitExceededError);

      // Caso A between siblings under the SAME parent -> SUCCEEDS (does not double-count source!)
      // In 2027-04: Alimentação=50000, subA=30000, subC=20000 (sum=50000). Merge subC -> subD (same parent, no budget in 2027-04)
      const subC = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Lanches',
      });
      const subD = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Bebidas',
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        yearMonth: '2027-04',
        limitCents: 50000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: subA.id,
        yearMonth: '2027-04',
        limitCents: 30000,
      });
      const subCBudget = await createBudgetUseCase.execute({
        userId,
        categoryId: subC.id,
        yearMonth: '2027-04',
        limitCents: 20000,
      });
      const subCTxId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: subC.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 1500,
        date: '2026-12-03',
      });

      await deleteCategoryWithMergeUseCase.execute({
        userId,
        categoryId: subC.id,
        targetCategoryId: subD.id,
      });

      // Verify subC deleted, its budget and transaction moved atomically to subD
      expect(await categoryRepository.findByIdAndUserId(subC.id, userId)).toBeNull();
      const movedBudget = await budgetRepository.findByIdAndUserId(subCBudget.id, userId);
      expect(movedBudget?.categoryId).toBe(subD.id);
      const movedTxRows = await dataSource!.query<Array<{ category_id: string }>>(
        `SELECT "category_id" FROM "transactions" WHERE "id" = $1`,
        [subCTxId],
      );
      expect(movedTxRows).toEqual([{ category_id: subD.id }]);

      // Caso B: target is root without budget in 2027-05, but has budgeted subcategory with 40000 in 2027-05;
      // source has budget 20000 in 2027-05 -> 40000 > 20000 -> CategoryMergeBudgetLimitExceededError
      const targetRootCaseB = await createCategoryUseCase.execute({
        userId,
        displayName: 'Transporte',
        type: CategoryType.EXPENSE,
      });
      const targetChildCaseB = await createCategoryUseCase.execute({
        userId,
        parentId: targetRootCaseB.id,
        displayName: 'Combustível',
      });
      const sourceCaseB = await createCategoryUseCase.execute({
        userId,
        displayName: 'Mobilidade',
        type: CategoryType.EXPENSE,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: targetChildCaseB.id,
        yearMonth: '2027-05',
        limitCents: 40000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: sourceCaseB.id,
        yearMonth: '2027-05',
        limitCents: 20000,
      });

      await expect(
        deleteCategoryWithMergeUseCase.execute({
          userId,
          categoryId: sourceCaseB.id,
          targetCategoryId: targetRootCaseB.id,
        }),
      ).rejects.toBeInstanceOf(CategoryMergeBudgetLimitExceededError);

      // 4. UpdateCategoryUseCase (parentId):
      // Moving sourceCaseB (20000 in 2027-05) under Alimentação where 2027-05 Alimentação=30000 and subA=15000 -> 35000 > 30000 -> blocked!
      await createBudgetUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        yearMonth: '2027-05',
        limitCents: 30000,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: subA.id,
        yearMonth: '2027-05',
        limitCents: 15000,
      });

      await expect(
        updateCategoryUseCase.execute({
          userId,
          categoryId: sourceCaseB.id,
          patch: { parentId: alimentacao.id },
        }),
      ).rejects.toBeInstanceOf(CategoryMoveBudgetLimitExceededError);

      // Moving sourceCaseB under targetRootCaseB? Wait: targetRootCaseB has no budget in 2027-05, or under a parent where it fits -> succeeds!
      const newParentFits = await createCategoryUseCase.execute({
        userId,
        displayName: 'Mobilidade Pai',
        type: CategoryType.EXPENSE,
      });
      await createBudgetUseCase.execute({
        userId,
        categoryId: newParentFits.id,
        yearMonth: '2027-05',
        limitCents: 50000,
      });

      const demoted = await updateCategoryUseCase.execute({
        userId,
        categoryId: sourceCaseB.id,
        patch: { parentId: newParentFits.id },
      });
      expect(demoted.parentId).toBe(newParentFits.id);

      // Promoting back to root (parentId: null) succeeds
      const promoted = await updateCategoryUseCase.execute({
        userId,
        categoryId: sourceCaseB.id,
        patch: { parentId: null },
      });
      expect(promoted.parentId).toBeNull();
    });
  });

  describe('Bloco C — Concorrência Real (PostgreSQL 16 READ COMMITTED)', () => {
    it('serializes concurrent CreateBudgetUseCase calls on sibling subcategories without write-skew or deadlock', async () => {
      const userId = await createUserFixture('concurrency');

      const root = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const subA = await createCategoryUseCase.execute({
        userId,
        parentId: root.id,
        displayName: 'Mercado',
      });
      const subB = await createCategoryUseCase.execute({
        userId,
        parentId: root.id,
        displayName: 'Restaurantes',
      });

      await createBudgetUseCase.execute({
        userId,
        categoryId: root.id,
        yearMonth: '2026-12',
        limitCents: 50000,
      });

      const [resultA, resultB] = await Promise.allSettled([
        createBudgetUseCase.execute({
          userId,
          categoryId: subA.id,
          yearMonth: '2026-12',
          limitCents: 30000,
        }),
        createBudgetUseCase.execute({
          userId,
          categoryId: subB.id,
          yearMonth: '2026-12',
          limitCents: 30000,
        }),
      ]);

      const results = [resultA, resultB];
      const fulfilled = results.filter(result => result.status === 'fulfilled');
      const rejected = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBeInstanceOf(BudgetParentLimitExceededError);

      const childrenSumRows = await dataSource!.query<Array<{ total_cents: string }>>(
        `
          SELECT COALESCE(SUM(b."limit_cents"), 0)::bigint AS "total_cents"
          FROM "budgets" b
          INNER JOIN "categories" c ON c."id" = b."category_id"
          WHERE b."user_id" = $1
            AND b."year_month" = '2026-12'
            AND c."parent_id" = $2
        `,
        [userId, root.id],
      );
      expect(childrenSumRows).toEqual([{ total_cents: '30000' }]);
    });
  });

  async function assertBudgetsSchemaPresent(): Promise<void> {
    const userColumns = await dataSource!.query<ColumnMetadataRow[]>(`
      SELECT column_name, is_nullable, udt_name, character_maximum_length, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'timezone'
    `);
    expect(userColumns).toHaveLength(1);
    expect(userColumns[0]).toMatchObject({
      column_name: 'timezone',
      is_nullable: 'NO',
      udt_name: 'varchar',
      character_maximum_length: 64,
    });
    expect(userColumns[0].column_default).toContain('America/Sao_Paulo');

    const userConstraints = await loadConstraints('public.users');
    expect(userConstraints.find(row => row.conname === 'CHK_users_timezone_format')).toMatchObject({
      contype: 'c',
      convalidated: false,
    });

    const budgetColumns = await dataSource!.query<ColumnMetadataRow[]>(`
      SELECT column_name, is_nullable, udt_name, character_maximum_length, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'budgets'
      ORDER BY ordinal_position
    `);
    expect(budgetColumns.map(col => col.column_name)).toEqual([
      'id',
      'user_id',
      'category_id',
      'year_month',
      'limit_cents',
      'created_at',
      'updated_at',
    ]);

    const budgetConstraints = await loadConstraints('public.budgets');
    expect(budgetConstraints.find(row => row.conname === 'PK_budgets')).toMatchObject({ contype: 'p' });
    expect(budgetConstraints.find(row => row.conname === 'FK_budgets_user')).toMatchObject({
      contype: 'f',
      confdeltype: 'c', // CASCADE
    });
    expect(budgetConstraints.find(row => row.conname === 'FK_budgets_category')).toMatchObject({
      contype: 'f',
      confdeltype: 'a', // NO ACTION
    });
    expect(budgetConstraints.find(row => row.conname === 'UQ_budgets_user_category_month')).toMatchObject({
      contype: 'u',
    });
    expect(budgetConstraints.find(row => row.conname === 'CHK_budgets_limit_cents')).toMatchObject({ contype: 'c' });
    expect(budgetConstraints.find(row => row.conname === 'CHK_budgets_year_month')).toMatchObject({ contype: 'c' });

    const budgetIndexes = await dataSource!.query<IndexRow[]>(`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'budgets'
    `);
    expect(budgetIndexes.map(row => row.indexname)).toEqual(
      expect.arrayContaining(['idx_budgets_user_month', 'idx_budgets_category_user_month']),
    );

    const procs = await dataSource!.query<ProcRow[]>(
      `SELECT proname FROM pg_proc WHERE proname IN ('validate_budget_integrity', 'validate_category_budget_integrity')`,
    );
    expect(procs).toHaveLength(2);

    const triggers = await dataSource!.query<TriggerRow[]>(
      `
        SELECT tgname
        FROM pg_trigger
        WHERE tgname IN ('trg_budgets_updated_at', 'trg_budgets_validate_integrity', 'trg_categories_validate_budget_integrity')
          AND NOT tgisinternal
      `,
    );
    expect(triggers).toHaveLength(3);
  }

  async function loadConstraints(regclassName: string): Promise<ConstraintRow[]> {
    return dataSource!.query<ConstraintRow[]>(
      `
        SELECT
          conname,
          contype::text AS contype,
          confdeltype::text AS confdeltype,
          convalidated,
          pg_get_constraintdef(oid) AS definition
        FROM pg_constraint
        WHERE conrelid = $1::regclass
      `,
      [regclassName],
    );
  }

  async function runMigration(operation: (queryRunner: QueryRunner) => Promise<void>): Promise<void> {
    const queryRunner = dataSource!.createQueryRunner();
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
  }

  async function createUserFixture(prefix: string): Promise<string> {
    const userId = randomUUID();
    const email = `${prefix}-${userId}@example.com`;
    await dataSource!.query(
      `
        INSERT INTO "users" ("id", "email", "status", "credential_version")
        VALUES ($1, $2, $3, 1)
      `,
      [userId, email, UserStatus.ACTIVE],
    );
    return userId;
  }

  async function createAccountFixture(params: {
    userId: string;
    accountType: AccountType;
    name: string;
    initialBalanceCents: number;
    includeInTotal: boolean;
    isArchived: boolean;
    isDefault: boolean;
  }): Promise<string> {
    const templateId = randomUUID();
    const accountId = randomUUID();

    await dataSource!.query(
      `
        INSERT INTO "account_templates" ("id", "template_type", "owner_user_id", "name", "is_active")
        VALUES ($1, 'CUSTOM', $2, $3, true)
      `,
      [templateId, params.userId, `${params.name} Template`],
    );
    await dataSource!.query(
      `
        INSERT INTO "accounts" (
          "id", "user_id", "template_id", "account_type", "name",
          "initial_balance_cents", "include_in_total", "is_archived", "is_default"
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        accountId,
        params.userId,
        templateId,
        params.accountType,
        params.name,
        params.initialBalanceCents.toString(),
        params.includeInTotal,
        params.isArchived,
        params.isDefault,
      ],
    );

    return accountId;
  }

  async function insertCategoryFixture(params: {
    userId: string;
    parentId?: string | null;
    name: string;
    displayName: string;
    type?: CategoryType;
    isSystem?: boolean;
    isArchived?: boolean;
  }): Promise<string> {
    const categoryId = randomUUID();
    const isArchived = params.isArchived ?? false;

    await dataSource!.query(
      `
        INSERT INTO "categories" (
          "id", "user_id", "parent_id", "name", "display_name",
          "type", "is_system", "is_archived", "archived_at"
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        categoryId,
        params.userId,
        params.parentId ?? null,
        params.name,
        params.displayName,
        params.type ?? CategoryType.EXPENSE,
        params.isSystem ?? false,
        isArchived,
        isArchived ? new Date('2026-12-01T00:00:00.000Z') : null,
      ],
    );

    return categoryId;
  }

  async function insertTransactionFixture(params: {
    userId: string;
    accountId: string;
    destinationAccountId?: string | null;
    categoryId: string;
    type: TransactionType;
    status: TransactionStatus;
    amountCents: number;
    date: string;
    deletedAt?: Date | null;
  }): Promise<string> {
    const transactionId = randomUUID();
    const effectiveAt = params.status === TransactionStatus.EFFECTIVE ? new Date('2026-12-03T12:00:00.000Z') : null;

    await dataSource!.query(
      `
        INSERT INTO "transactions" (
          "id", "user_id", "account_id", "destination_account_id", "category_id",
          "type", "status", "amount_cents", "date", "effective_at", "deleted_at"
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      `,
      [
        transactionId,
        params.userId,
        params.accountId,
        params.destinationAccountId ?? null,
        params.categoryId,
        params.type,
        params.status,
        params.amountCents.toString(),
        params.date,
        effectiveAt,
        params.deletedAt ?? null,
      ],
    );

    return transactionId;
  }
});
