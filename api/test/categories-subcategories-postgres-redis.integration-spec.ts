import {
  AccountType,
  CategoryType,
  ColorToken,
  IconKey,
  TransactionStatus,
  TransactionType,
  UserStatus,
} from '@/common/models/enums';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { ENTITIES } from '@/config/entities';
import { AddCategorySubcategories1789200000000 } from '@/database/migrations/1789200000000-AddCategorySubcategories';
import { AddUserTimezoneAndBudgets1789300000000 } from '@/database/migrations/1789300000000-AddUserTimezoneAndBudgets';
import { RedisService } from '@/database/redis/redis.service';
import {
  CategoryHasActiveSubcategoriesError,
  CategoryHasSubcategoriesError,
  CategoryHierarchyDepthExceededError,
  CategoryParentArchivedError,
  CategoryParentNotFoundError,
  CategoryParentTypeMismatchError,
} from '@/modules/categories/application/errors';
import { ArchiveCategoryUseCase } from '@/modules/categories/application/use-cases/archive-category/archive-category.use-case';
import { CreateCategoryUseCase } from '@/modules/categories/application/use-cases/create-category/create-category.use-case';
import { DeleteCategoryWithMergeUseCase } from '@/modules/categories/application/use-cases/delete-category-with-merge/delete-category-with-merge.use-case';
import { DeleteCategoryUseCase } from '@/modules/categories/application/use-cases/delete-category/delete-category.use-case';
import { GetCategoryUseCase } from '@/modules/categories/application/use-cases/get-category/get-category.use-case';
import { ListCategoriesUseCase } from '@/modules/categories/application/use-cases/list-categories/list-categories.use-case';
import { UnarchiveCategoryUseCase } from '@/modules/categories/application/use-cases/unarchive-category/unarchive-category.use-case';
import { UpdateCategoryUseCase } from '@/modules/categories/application/use-cases/update-category/update-category.use-case';
import { CategoryFactory } from '@/modules/categories/domain/factories/category.factory';
import { BudgetCategoryLifecycleAdapter } from '@/modules/budgets/infrastructure/adapters/budget-category-lifecycle.adapter';
import { CategoryHierarchyQueryAdapter } from '@/modules/categories/infrastructure/adapters/category-hierarchy-query.adapter';
import { CachedCategoryRepository } from '@/modules/categories/infrastructure/persistence/cached-category.repository';
import { CategoryRepository } from '@/modules/categories/infrastructure/persistence/category.repository';
import { CategoryOrmEntity } from '@/modules/categories/infrastructure/persistence/model/category.entity';
import { FiscalNoteTransactionLifecyclePort } from '@/modules/fiscal-notes/application/ports';
import { ListTransactionsUseCase } from '@/modules/transactions/application/use-cases/list-transactions/list-transactions.use-case';
import { ITransactionAttachmentRepository } from '@/modules/transactions/domain/repositories/transaction-attachment.repository.interface';
import { TransactionOrmEntity } from '@/modules/transactions/infrastructure/persistence/transaction-orm.entity';
import { TransactionRepository } from '@/modules/transactions/infrastructure/persistence/transaction.repository';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource, QueryRunner } from 'typeorm';

interface ColumnMetadataRow {
  column_name: string;
  is_nullable: 'YES' | 'NO';
  udt_name: string;
}

interface ConstraintRow {
  conname: string;
  contype: string;
  confdeltype: string;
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

interface CategoryIdParentRow {
  id: string;
  parent_id: string | null;
}

interface CountRow {
  total: string;
}

interface TransactionCategoryRow {
  id: string;
  category_id: string;
}

interface CategoryConcurrencyRow {
  id: string;
  parent_id: string | null;
  is_archived: boolean;
}

describe('Categories subcategories PostgreSQL 16 + Redis 7 integration', () => {
  const redisPassword = 'categories-subcategories-integration';

  let postgres: StartedPostgreSqlContainer | undefined;
  let redisContainer: StartedRedisContainer | undefined;
  let dataSource: DataSource | undefined;
  let redisClient: Redis | undefined;
  let redisService: RedisService;

  let baseCategoryRepository: CategoryRepository;
  let cachedCategoryRepository: CachedCategoryRepository;
  let transactionRepository: TransactionRepository;

  let createCategoryUseCase: CreateCategoryUseCase;
  let updateCategoryUseCase: UpdateCategoryUseCase;
  let archiveCategoryUseCase: ArchiveCategoryUseCase;
  let unarchiveCategoryUseCase: UnarchiveCategoryUseCase;
  let deleteCategoryUseCase: DeleteCategoryUseCase;
  let deleteCategoryWithMergeUseCase: DeleteCategoryWithMergeUseCase;
  let listCategoriesUseCase: ListCategoriesUseCase;
  let getCategoryUseCase: GetCategoryUseCase;
  let listTransactionsUseCase: ListTransactionsUseCase;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('danfy_categories_subcategories')
      .withUsername('danfy')
      .withPassword('integration-postgres-password')
      .start();

    redisContainer = await new RedisContainer('redis:7-alpine').withPassword(redisPassword).start();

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

    redisClient = new Redis({
      host: redisContainer.getHost(),
      port: redisContainer.getPort(),
      password: redisPassword,
      maxRetriesPerRequest: 1,
    });
    redisService = new RedisService(redisClient);

    baseCategoryRepository = new CategoryRepository(dataSource.getRepository(CategoryOrmEntity));
    cachedCategoryRepository = new CachedCategoryRepository(baseCategoryRepository, redisService);
    transactionRepository = new TransactionRepository(dataSource.getRepository(TransactionOrmEntity));

    const budgetCategoryLifecycleAdapter = new BudgetCategoryLifecycleAdapter();

    createCategoryUseCase = new CreateCategoryUseCase(cachedCategoryRepository, dataSource);
    updateCategoryUseCase = new UpdateCategoryUseCase(
      cachedCategoryRepository,
      dataSource,
      budgetCategoryLifecycleAdapter,
    );
    archiveCategoryUseCase = new ArchiveCategoryUseCase(cachedCategoryRepository, dataSource);
    unarchiveCategoryUseCase = new UnarchiveCategoryUseCase(cachedCategoryRepository, dataSource);
    deleteCategoryUseCase = new DeleteCategoryUseCase(
      cachedCategoryRepository,
      dataSource,
      budgetCategoryLifecycleAdapter,
    );
    deleteCategoryWithMergeUseCase = new DeleteCategoryWithMergeUseCase(
      cachedCategoryRepository,
      dataSource,
      budgetCategoryLifecycleAdapter,
    );
    listCategoriesUseCase = new ListCategoriesUseCase(cachedCategoryRepository);
    getCategoryUseCase = new GetCategoryUseCase(cachedCategoryRepository);

    const attachmentRepositoryStub = {
      countActiveByTransactionIds: jest.fn<Promise<Map<string, number>>, [string[]]>(() =>
        Promise.resolve(new Map<string, number>()),
      ),
    } as unknown as ITransactionAttachmentRepository;

    const fiscalNoteLifecyclePortStub = {
      findActiveTransactionIds: jest.fn<Promise<Set<string>>, [string[]]>(() => Promise.resolve(new Set<string>())),
    } as unknown as FiscalNoteTransactionLifecyclePort;

    listTransactionsUseCase = new ListTransactionsUseCase(
      transactionRepository,
      attachmentRepositoryStub,
      fiscalNoteLifecyclePortStub,
      new CategoryHierarchyQueryAdapter(cachedCategoryRepository),
    );
  });

  afterAll(async () => {
    try {
      if (redisClient) {
        if (redisClient.status === 'ready') {
          await redisClient.quit();
        } else {
          redisClient.disconnect();
        }
      }
    } finally {
      try {
        if (dataSource?.isInitialized) {
          await dataSource.destroy();
        }
      } finally {
        await Promise.all([postgres?.stop(), redisContainer?.stop()]);
      }
    }
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    await redisClient!.flushdb();
    await dataSource!.query(
      'TRUNCATE TABLE "transactions", "categories", "accounts", "account_templates", "users" CASCADE',
    );
  });

  describe('Bloco A — Migration up/down/up, compatibilidade N/N+1 e proteção no PostgreSQL', () => {
    it('executes AddCategorySubcategories1789200000000 up -> down -> up cleanly with structural idempotency', async () => {
      const migration = new AddCategorySubcategories1789200000000();
      const budgetsMigration = new AddUserTimezoneAndBudgets1789300000000();

      await assertUpSchemaPresent();

      let budgetsRolledBack = false;
      let migrationRolledBack = false;
      try {
        // Reverte antes a migration posterior (1789300000000), cujo trigger em categories.parent_id depende desta coluna.
        await runMigration(queryRunner => budgetsMigration.down(queryRunner));
        budgetsRolledBack = true;

        await runMigration(queryRunner => migration.down(queryRunner));
        migrationRolledBack = true;

        const columnsAfterDown = await loadCategoryColumns();
        expect(columnsAfterDown.find(column => column.column_name === 'parent_id')).toBeUndefined();

        const constraintsAfterDown = await loadCategoryConstraints();
        expect(constraintsAfterDown.map(row => row.conname)).not.toContain('FK_categories_parent');
        expect(constraintsAfterDown.map(row => row.conname)).not.toContain('CHK_categories_parent_not_self');

        const indexesAfterDown = await loadCategoryIndexes();
        expect(indexesAfterDown.map(row => row.indexname)).not.toContain('idx_categories_parent_user');

        const uniqueAfterDown = indexesAfterDown.find(
          row => row.indexname === 'UQ_categories_user_type_name_not_archived',
        );
        expect(uniqueAfterDown).toBeDefined();
        expect(uniqueAfterDown?.indexdef).not.toMatch(/NULLS NOT DISTINCT/i);
        expect(uniqueAfterDown?.indexdef).not.toContain('parent_id');

        const procAfterDown = await dataSource!.query<ProcRow[]>(
          `SELECT proname FROM pg_proc WHERE proname = 'validate_category_hierarchy'`,
        );
        expect(procAfterDown).toHaveLength(0);

        const triggerAfterDown = await dataSource!.query<TriggerRow[]>(
          `SELECT tgname FROM pg_trigger WHERE tgname = 'trg_categories_validate_hierarchy' AND NOT tgisinternal`,
        );
        expect(triggerAfterDown).toHaveLength(0);
      } finally {
        if (migrationRolledBack) {
          await runMigration(queryRunner => migration.up(queryRunner));
        }
        if (budgetsRolledBack) {
          await runMigration(queryRunner => budgetsMigration.up(queryRunner));
        }
      }

      await assertUpSchemaPresent();
    });

    it('blocks migration.down() before mutating schema when subcategories or scoped active duplicates exist', async () => {
      const userId = await createUserFixture('down-gate');
      const rootA = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const rootB = await createCategoryUseCase.execute({
        userId,
        displayName: 'Transporte',
        type: CategoryType.EXPENSE,
      });
      await createCategoryUseCase.execute({
        userId,
        parentId: rootA.id,
        displayName: 'Outros',
      });
      await createCategoryUseCase.execute({
        userId,
        parentId: rootB.id,
        displayName: 'Outros',
      });

      const migration = new AddCategorySubcategories1789200000000();
      const queryRunner = dataSource!.createQueryRunner();
      await queryRunner.connect();

      try {
        await expect(migration.down(queryRunner)).rejects.toThrow(
          /Cannot revert AddCategorySubcategories1789200000000 while 2 subcategory row\(s\) exist/i,
        );
      } finally {
        await queryRunner.release();
      }

      // Schema objects must remain completely intact (gate failed before any DROP)
      await assertUpSchemaPresent();

      // Also verify the duplicate-name gate independently when no subcategories exist
      await dataSource!.query(`DELETE FROM "categories" WHERE "parent_id" IS NOT NULL`);
      await dataSource!.query(`DROP INDEX IF EXISTS "UQ_categories_user_type_name_not_archived"`);
      await dataSource!.query(
        `
          INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
          VALUES ($1, $2, NULL, 'duplicada', 'Duplicada', 'EXPENSE', false, false),
                 ($3, $2, NULL, 'duplicada', 'Duplicada 2', 'EXPENSE', false, false)
        `,
        [randomUUID(), userId, randomUUID()],
      );

      const dupQueryRunner = dataSource!.createQueryRunner();
      await dupQueryRunner.connect();
      try {
        await expect(migration.down(dupQueryRunner)).rejects.toThrow(
          /Cannot revert AddCategorySubcategories1789200000000 while duplicate active category names exist/i,
        );
      } finally {
        await dupQueryRunner.release();
      }

      // Restore unique index and clean up duplicates before assertUpSchemaPresent
      await dataSource!.query(`DELETE FROM "categories" WHERE "user_id" = $1 AND "name" = 'duplicada'`, [userId]);
      await dataSource!.query(`
        CREATE UNIQUE INDEX "UQ_categories_user_type_name_not_archived"
        ON "categories" ("user_id", "type", "parent_id", "name")
        NULLS NOT DISTINCT
        WHERE "is_archived" = false
      `);
      await assertUpSchemaPresent();
    });

    it('preserves Code N inserts without parent_id and enforces UQ_categories_user_type_name_not_archived with NULLS NOT DISTINCT', async () => {
      const userId = await createUserFixture('code-n');
      const legacyRootId = randomUUID();

      await dataSource!.query(
        `
          INSERT INTO "categories" ("id", "user_id", "name", "display_name", "type", "is_system", "is_archived")
          VALUES ($1, $2, 'alimentacao', 'Alimentação', 'EXPENSE', false, false)
        `,
        [legacyRootId, userId],
      );

      const persistedLegacy = await dataSource!.query<CategoryIdParentRow[]>(
        `SELECT "id", "parent_id" FROM "categories" WHERE "id" = $1`,
        [legacyRootId],
      );
      expect(persistedLegacy).toEqual([{ id: legacyRootId, parent_id: null }]);

      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, 'alimentacao', 'Alimentacao', 'EXPENSE', false, false)
          `,
          [randomUUID(), userId],
        ),
      ).rejects.toMatchObject({
        driverError: {
          code: '23505',
          constraint: 'UQ_categories_user_type_name_not_archived',
        },
      });

      const transportRootId = randomUUID();
      await dataSource!.query(
        `
          INSERT INTO "categories" ("id", "user_id", "name", "display_name", "type", "is_system", "is_archived")
          VALUES ($1, $2, 'transporte', 'Transporte', 'EXPENSE', false, false)
        `,
        [transportRootId, userId],
      );

      const rootOutrosId = randomUUID();
      const foodOutrosId = randomUUID();
      const transportOutrosId = randomUUID();

      await dataSource!.query(
        `
          INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
          VALUES
            ($1, $2, NULL, 'outros', 'Outros', 'EXPENSE', false, false),
            ($3, $2, $4, 'outros', 'Outros', 'EXPENSE', false, false),
            ($5, $2, $6, 'outros', 'Outros', 'EXPENSE', false, false)
        `,
        [rootOutrosId, userId, foodOutrosId, legacyRootId, transportOutrosId, transportRootId],
      );

      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'outros', 'Outros', 'EXPENSE', false, false)
          `,
          [randomUUID(), userId, legacyRootId],
        ),
      ).rejects.toMatchObject({
        driverError: {
          code: '23505',
          constraint: 'UQ_categories_user_type_name_not_archived',
        },
      });
    });

    it('blocks direct SQL hierarchy violations via trg_categories_validate_hierarchy and CHK_categories_parent_not_self', async () => {
      const userId = await createUserFixture('trigger-owner');
      const otherUserId = await createUserFixture('trigger-other');

      const rootExpenseId = randomUUID();
      const subExpenseId = randomUUID();
      const otherRootExpenseId = randomUUID();
      const rootIncomeId = randomUUID();
      const systemCategoryId = randomUUID();
      const transferCategoryId = randomUUID();
      const adjustmentCategoryId = randomUUID();
      const otherUserRootId = randomUUID();

      await dataSource!.query(
        `
          INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
          VALUES
            ($1, $2, NULL, 'alimentacao', 'Alimentação', 'EXPENSE', false, false),
            ($3, $2, $1, 'delivery', 'Delivery', 'EXPENSE', false, false),
            ($4, $2, NULL, 'lazer', 'Lazer', 'EXPENSE', false, false),
            ($5, $2, NULL, 'salario', 'Salário', 'INCOME', false, false),
            ($6, $2, NULL, 'sistema', 'Sistema', 'EXPENSE', true, false),
            ($7, $2, NULL, 'transferencia', 'Transferência', 'TRANSFER', true, false),
            ($8, $2, NULL, 'ajuste', 'Ajuste', 'ADJUSTMENT', true, false),
            ($9, $10, NULL, 'terceiro', 'Terceiro', 'EXPENSE', false, false)
        `,
        [
          rootExpenseId,
          userId,
          subExpenseId,
          otherRootExpenseId,
          rootIncomeId,
          systemCategoryId,
          transferCategoryId,
          adjustmentCategoryId,
          otherUserRootId,
          otherUserId,
        ],
      );

      // 3rd level
      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'terceiro-nivel', 'Terceiro Nível', 'EXPENSE', false, false)
          `,
          [randomUUID(), userId, subExpenseId],
        ),
      ).rejects.toThrow(/maximum depth of 2 levels exceeded/i);

      // Cross-tenant parent
      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'cross-tenant', 'Cross Tenant', 'EXPENSE', false, false)
          `,
          [randomUUID(), userId, otherUserRootId],
        ),
      ).rejects.toThrow(/must belong to the same user/i);

      // Divergent type
      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'tipo-errado', 'Tipo Errado', 'INCOME', false, false)
          `,
          [randomUUID(), userId, rootExpenseId],
        ),
      ).rejects.toThrow(/must have the same type/i);

      // System or technical parent
      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'filha-sistema', 'Filha Sistema', 'EXPENSE', false, false)
          `,
          [randomUUID(), userId, systemCategoryId],
        ),
      ).rejects.toThrow(/cannot be a system or technical category/i);

      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'filha-transfer-exp', 'Filha Transfer Exp', 'EXPENSE', false, false)
          `,
          [randomUUID(), userId, transferCategoryId],
        ),
      ).rejects.toThrow(/must have the same type/i);

      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'filha-adjustment-exp', 'Filha Adjustment Exp', 'EXPENSE', false, false)
          `,
          [randomUUID(), userId, adjustmentCategoryId],
        ),
      ).rejects.toThrow(/must have the same type/i);

      // System or technical child with parent_id
      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'child-sys', 'Child Sys', 'EXPENSE', true, false)
          `,
          [randomUUID(), userId, rootExpenseId],
        ),
      ).rejects.toThrow(/System or technical category cannot be a subcategory/i);

      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'child-transfer', 'Child Transfer', 'TRANSFER', false, false)
          `,
          [randomUUID(), userId, rootExpenseId],
        ),
      ).rejects.toThrow(/System or technical category cannot be a subcategory/i);

      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'child-adj', 'Child Adj', 'ADJUSTMENT', false, false)
          `,
          [randomUUID(), userId, rootExpenseId],
        ),
      ).rejects.toThrow(/System or technical category cannot be a subcategory/i);

      // Demote root that already has active child
      await expect(
        dataSource!.query(`UPDATE "categories" SET "parent_id" = $1 WHERE "id" = $2`, [
          otherRootExpenseId,
          rootExpenseId,
        ]),
      ).rejects.toThrow(/Cannot demote a category that already has subcategories/i);

      // Archive root while it still has an active subcategory
      await expect(
        dataSource!.query(`UPDATE "categories" SET "is_archived" = true, "archived_at" = NOW() WHERE "id" = $1`, [
          rootExpenseId,
        ]),
      ).rejects.toThrow(/Cannot archive a category that has active subcategories/i);

      // Demote root that already has archived child
      await dataSource!.query(`UPDATE "categories" SET "is_archived" = true, "archived_at" = NOW() WHERE "id" = $1`, [
        subExpenseId,
      ]);
      await expect(
        dataSource!.query(`UPDATE "categories" SET "parent_id" = $1 WHERE "id" = $2`, [
          otherRootExpenseId,
          rootExpenseId,
        ]),
      ).rejects.toThrow(/Cannot demote a category that already has subcategories/i);

      // Change type / is_system / user_id on root with child
      await expect(
        dataSource!.query(`UPDATE "categories" SET "type" = 'INCOME' WHERE "id" = $1`, [rootExpenseId]),
      ).rejects.toThrow(/Cannot change user_id, type or is_system/i);

      await expect(
        dataSource!.query(`UPDATE "categories" SET "is_system" = true WHERE "id" = $1`, [rootExpenseId]),
      ).rejects.toThrow(/Cannot change user_id, type or is_system/i);

      // Self-reference (CHK_categories_parent_not_self): UPDATE on existing root passes BEFORE trigger and hits CHECK
      await expect(
        dataSource!.query(`UPDATE "categories" SET "parent_id" = "id" WHERE "id" = $1`, [otherRootExpenseId]),
      ).rejects.toMatchObject({
        driverError: {
          code: '23514',
          constraint: 'CHK_categories_parent_not_self',
        },
      });

      // Archive root after all subcategories are archived -> passes
      await dataSource!.query(`UPDATE "categories" SET "is_archived" = true, "archived_at" = NOW() WHERE "id" = $1`, [
        rootExpenseId,
      ]);
      const archivedParentRow = await dataSource!.query<Array<{ is_archived: boolean }>>(
        `SELECT "is_archived" FROM "categories" WHERE "id" = $1`,
        [rootExpenseId],
      );
      expect(archivedParentRow).toEqual([{ is_archived: true }]);

      // Insert new active subcategory under archived parent -> fails
      await expect(
        dataSource!.query(
          `
            INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
            VALUES ($1, $2, $3, 'nova-sob-arquivado', 'Nova Sob Arquivado', 'EXPENSE', false, false)
          `,
          [randomUUID(), userId, rootExpenseId],
        ),
      ).rejects.toThrow(/Cannot create or activate a subcategory under an archived parent category/i);

      // Reactivate archived subcategory while parent is archived -> fails
      await expect(
        dataSource!.query(`UPDATE "categories" SET "is_archived" = false, "archived_at" = NULL WHERE "id" = $1`, [
          subExpenseId,
        ]),
      ).rejects.toThrow(/Cannot create or activate a subcategory under an archived parent category/i);

      // Unarchive parent first, then unarchive subcategory -> passes
      await dataSource!.query(`UPDATE "categories" SET "is_archived" = false, "archived_at" = NULL WHERE "id" = $1`, [
        rootExpenseId,
      ]);
      await dataSource!.query(`UPDATE "categories" SET "is_archived" = false, "archived_at" = NULL WHERE "id" = $1`, [
        subExpenseId,
      ]);
      const unarchivedRows = await dataSource!.query<Array<{ id: string; is_archived: boolean }>>(
        `SELECT "id", "is_archived" FROM "categories" WHERE "id" = ANY($1::uuid[]) ORDER BY "id" ASC`,
        [[rootExpenseId, subExpenseId]],
      );
      expect(unarchivedRows).toEqual([rootExpenseId, subExpenseId].sort().map(id => ({ id, is_archived: false })));
    });

    it('blocks deleting parent category via FK_categories_parent (23503) while allowing cascade delete from users', async () => {
      const userId = await createUserFixture('cascade-user');
      const root = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      await createCategoryUseCase.execute({
        userId,
        parentId: root.id,
        displayName: 'Restaurantes',
      });

      await expect(dataSource!.query(`DELETE FROM "categories" WHERE "id" = $1`, [root.id])).rejects.toMatchObject({
        driverError: {
          code: '23503',
          constraint: 'FK_categories_parent',
        },
      });

      await dataSource!.query(`DELETE FROM "users" WHERE "id" = $1`, [userId]);

      const remainingUsers = await dataSource!.query<CountRow[]>(
        `SELECT COUNT(*)::text AS total FROM "users" WHERE "id" = $1`,
        [userId],
      );
      const remainingCategories = await dataSource!.query<CountRow[]>(
        `SELECT COUNT(*)::text AS total FROM "categories" WHERE "user_id" = $1`,
        [userId],
      );
      expect(remainingUsers).toEqual([{ total: '0' }]);
      expect(remainingCategories).toEqual([{ total: '0' }]);
    });
  });

  describe('Bloco B — Ciclo de vida completo, reorganização e concorrência real', () => {
    it('creates subcategory inheriting type and includeInReports while preserving null visual tokens and rejecting invalid parents', async () => {
      const userId = await createUserFixture('create-inherit');
      const otherUserId = await createUserFixture('create-other');

      const root = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
        colorToken: ColorToken.RED,
        iconKey: IconKey.UTENSILS,
        includeInReports: false,
      });

      const sub = await createCategoryUseCase.execute({
        userId,
        parentId: root.id,
        displayName: 'Restaurantes',
      });

      expect(sub.parentId).toBe(root.id);
      expect(sub.type).toBe(CategoryType.EXPENSE);
      expect(sub.includeInReports).toBe(false);
      expect(sub.colorToken).toBeNull();
      expect(sub.iconKey).toBeNull();

      // Divergent type
      await expect(
        createCategoryUseCase.execute({
          userId,
          parentId: root.id,
          displayName: 'Salário Extra',
          type: CategoryType.INCOME,
        }),
      ).rejects.toBeInstanceOf(CategoryParentTypeMismatchError);

      // 3rd level
      await expect(
        createCategoryUseCase.execute({
          userId,
          parentId: sub.id,
          displayName: 'Pizzaria',
        }),
      ).rejects.toBeInstanceOf(CategoryHierarchyDepthExceededError);

      // Parent from another user
      const otherUserRoot = await createCategoryUseCase.execute({
        userId: otherUserId,
        displayName: 'Transporte',
        type: CategoryType.EXPENSE,
      });
      await expect(
        createCategoryUseCase.execute({
          userId,
          parentId: otherUserRoot.id,
          displayName: 'Uber',
        }),
      ).rejects.toBeInstanceOf(CategoryParentNotFoundError);

      // System and technical parents
      const systemParentId = randomUUID();
      const transferParentId = randomUUID();
      await dataSource!.query(
        `
          INSERT INTO "categories" ("id", "user_id", "parent_id", "name", "display_name", "type", "is_system", "is_archived")
          VALUES
            ($1, $2, NULL, 'sistema-raiz', 'Sistema Raiz', 'EXPENSE', true, false),
            ($3, $2, NULL, 'transferencia-raiz', 'Transferência Raiz', 'TRANSFER', true, false)
        `,
        [systemParentId, userId, transferParentId],
      );

      await expect(
        createCategoryUseCase.execute({
          userId,
          parentId: systemParentId,
          displayName: 'Sub Sistema',
        }),
      ).rejects.toBeInstanceOf(CategoryParentNotFoundError);

      await expect(
        createCategoryUseCase.execute({
          userId,
          parentId: transferParentId,
          displayName: 'Sub Transferência',
        }),
      ).rejects.toBeInstanceOf(CategoryParentNotFoundError);

      // Archived parent
      const archivedRoot = await createCategoryUseCase.execute({
        userId,
        displayName: 'Arquivada',
        type: CategoryType.EXPENSE,
      });
      await archiveCategoryUseCase.execute({ userId, categoryId: archivedRoot.id });

      await expect(
        createCategoryUseCase.execute({
          userId,
          parentId: archivedRoot.id,
          displayName: 'Sub Arquivada',
        }),
      ).rejects.toBeInstanceOf(CategoryParentArchivedError);
    });

    it('lists tree paginated by roots with deterministic ordering, includeArchived, normalized search, and gets detail correctly', async () => {
      const userId = await createUserFixture('list-get');

      const alimentacao = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
        sortOrder: 1,
      });
      const acougue = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Açougue',
        sortOrder: 1,
      });
      const delivery = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Delivery',
        sortOrder: 2,
      });
      const padariaAntiga = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Padaria Antiga',
        sortOrder: 3,
      });
      await archiveCategoryUseCase.execute({ userId, categoryId: padariaAntiga.id });

      const transporte = await createCategoryUseCase.execute({
        userId,
        displayName: 'Transporte',
        type: CategoryType.EXPENSE,
        sortOrder: 2,
      });
      const combustivel = await createCategoryUseCase.execute({
        userId,
        parentId: transporte.id,
        displayName: 'Combustível',
        sortOrder: 1,
      });

      const lazer = await createCategoryUseCase.execute({
        userId,
        displayName: 'Lazer',
        type: CategoryType.EXPENSE,
        sortOrder: 3,
      });
      const cinema = await createCategoryUseCase.execute({
        userId,
        parentId: lazer.id,
        displayName: 'Cinema 100%',
        sortOrder: 1,
      });

      const viagensAntigas = await createCategoryUseCase.execute({
        userId,
        displayName: 'Viagens Antigas',
        type: CategoryType.EXPENSE,
        sortOrder: 4,
      });
      const passagens = await createCategoryUseCase.execute({
        userId,
        parentId: viagensAntigas.id,
        displayName: 'Passagens',
        sortOrder: 1,
      });
      await archiveCategoryUseCase.execute({ userId, categoryId: passagens.id });
      await archiveCategoryUseCase.execute({ userId, categoryId: viagensAntigas.id });

      // Page 1 of 2 (only roots count toward total)
      const page1 = await listCategoriesUseCase.execute({
        userId,
        includeArchived: false,
        page: 1,
        limit: 2,
      });
      expect(page1.total).toBe(3);
      expect(page1.totalPages).toBe(2);
      expect(page1.hasNextPage).toBe(true);
      expect(page1.hasPreviousPage).toBe(false);
      expect(page1.items.map(item => item.category.id)).toEqual([alimentacao.id, transporte.id]);
      expect(page1.items[0].children.map(child => child.id)).toEqual([acougue.id, delivery.id]);
      expect(page1.items[1].children.map(child => child.id)).toEqual([combustivel.id]);

      // Page 2 of 2
      const page2 = await listCategoriesUseCase.execute({
        userId,
        includeArchived: false,
        page: 2,
        limit: 2,
      });
      expect(page2.total).toBe(3);
      expect(page2.hasNextPage).toBe(false);
      expect(page2.hasPreviousPage).toBe(true);
      expect(page2.items.map(item => item.category.id)).toEqual([lazer.id]);
      expect(page2.items[0].children.map(child => child.id)).toEqual([cinema.id]);

      // includeArchived=true includes archived root and archived children
      const withArchived = await listCategoriesUseCase.execute({
        userId,
        includeArchived: true,
        page: 1,
        limit: 10,
      });
      expect(withArchived.total).toBe(4);
      expect(withArchived.items[0].children.map(child => child.id)).toEqual([
        acougue.id,
        delivery.id,
        padariaAntiga.id,
      ]);
      expect(withArchived.items[3].category.id).toBe(viagensAntigas.id);
      expect(withArchived.items[3].children.map(child => child.id)).toEqual([passagens.id]);

      // Search matching root (accent-insensitive) returns root with ALL visible children
      const searchRoot = await listCategoriesUseCase.execute({
        userId,
        search: 'alimentacao',
        includeArchived: false,
      });
      expect(searchRoot.total).toBe(1);
      expect(searchRoot.items[0].category.id).toBe(alimentacao.id);
      expect(searchRoot.items[0].children.map(child => child.id)).toEqual([acougue.id, delivery.id]);

      // Search matching only a child (accent-insensitive) returns root with ONLY matching child
      const searchChild = await listCategoriesUseCase.execute({
        userId,
        search: 'acougue',
        includeArchived: false,
      });
      expect(searchChild.total).toBe(1);
      expect(searchChild.items[0].category.id).toBe(alimentacao.id);
      expect(searchChild.items[0].children.map(child => child.id)).toEqual([acougue.id]);

      // Search with escaped wildcard character '%'
      const searchPercent = await listCategoriesUseCase.execute({
        userId,
        search: '100%',
        includeArchived: false,
      });
      expect(searchPercent.total).toBe(1);
      expect(searchPercent.items[0].category.id).toBe(lazer.id);
      expect(searchPercent.items[0].children.map(child => child.id)).toEqual([cinema.id]);

      // GetCategoryUseCase: active root default vs includeArchived=true
      const activeRootDefault = await getCategoryUseCase.execute({
        userId,
        categoryId: alimentacao.id,
      });
      expect(activeRootDefault.children?.map(child => child.id)).toEqual([acougue.id, delivery.id]);

      const activeRootWithArchived = await getCategoryUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        includeArchived: true,
      });
      expect(activeRootWithArchived.children?.map(child => child.id)).toEqual([
        acougue.id,
        delivery.id,
        padariaAntiga.id,
      ]);

      // GetCategoryUseCase: archived root without includeArchived returns archived children
      const archivedRootDetail = await getCategoryUseCase.execute({
        userId,
        categoryId: viagensAntigas.id,
      });
      expect(archivedRootDetail.children?.map(child => child.id)).toEqual([passagens.id]);

      // GetCategoryUseCase: subcategory omits children
      const subcategoryDetail = await getCategoryUseCase.execute({
        userId,
        categoryId: delivery.id,
      });
      expect(subcategoryDetail.category.parentId).toBe(alimentacao.id);
      expect(subcategoryDetail.children).toBeUndefined();
    });

    it('reorganizes subcategories (move, promote, demote) preserving id and transactions and blocks demoting root with archived child', async () => {
      const userId = await createUserFixture('reorg');
      const accountId = await createAccountFixture(userId);

      const alimentacao = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const transporte = await createCategoryUseCase.execute({
        userId,
        displayName: 'Transporte',
        type: CategoryType.EXPENSE,
      });
      const delivery = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Delivery',
      });
      const avulsa = await createCategoryUseCase.execute({
        userId,
        displayName: 'Avulsa',
        type: CategoryType.EXPENSE,
      });

      const txDeliveryId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: delivery.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 3000,
      });
      const txAvulsaId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: avulsa.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 1500,
      });

      // Move subcategory to another active root
      const moved = await updateCategoryUseCase.execute({
        userId,
        categoryId: delivery.id,
        patch: { parentId: transporte.id },
      });
      expect(moved.id).toBe(delivery.id);
      expect(moved.parentId).toBe(transporte.id);

      // Promote subcategory to root
      const promoted = await updateCategoryUseCase.execute({
        userId,
        categoryId: delivery.id,
        patch: { parentId: null },
      });
      expect(promoted.id).toBe(delivery.id);
      expect(promoted.parentId).toBeNull();

      // Demote root without children to subcategory
      const demoted = await updateCategoryUseCase.execute({
        userId,
        categoryId: avulsa.id,
        patch: { parentId: alimentacao.id },
      });
      expect(demoted.id).toBe(avulsa.id);
      expect(demoted.parentId).toBe(alimentacao.id);

      // Verify transactions remained bound to the exact same category IDs
      const txRows = await dataSource!.query<TransactionCategoryRow[]>(
        `SELECT "id", "category_id" FROM "transactions" WHERE "id" IN ($1, $2)`,
        [txDeliveryId, txAvulsaId],
      );
      expect(txRows).toEqual(
        expect.arrayContaining([
          { id: txDeliveryId, category_id: delivery.id },
          { id: txAvulsaId, category_id: avulsa.id },
        ]),
      );

      // Block demoting a root that has an archived child
      const rootWithArchivedChild = await createCategoryUseCase.execute({
        userId,
        displayName: 'Casa',
        type: CategoryType.EXPENSE,
      });
      const archivedChild = await createCategoryUseCase.execute({
        userId,
        parentId: rootWithArchivedChild.id,
        displayName: 'Reforma',
      });
      await archiveCategoryUseCase.execute({ userId, categoryId: archivedChild.id });

      await expect(
        updateCategoryUseCase.execute({
          userId,
          categoryId: rootWithArchivedChild.id,
          patch: { parentId: alimentacao.id },
        }),
      ).rejects.toBeInstanceOf(CategoryHierarchyDepthExceededError);
    });

    it('enforces explicit archive, unarchive, delete blocking, and subcategory merge into parent', async () => {
      const userId = await createUserFixture('lifecycle');
      const accountId = await createAccountFixture(userId);

      const alimentacao = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const delivery = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Delivery',
      });

      // Cannot archive root with active child
      await expect(archiveCategoryUseCase.execute({ userId, categoryId: alimentacao.id })).rejects.toBeInstanceOf(
        CategoryHasActiveSubcategoriesError,
      );

      // Archive child, then archive root
      await archiveCategoryUseCase.execute({ userId, categoryId: delivery.id });
      await archiveCategoryUseCase.execute({ userId, categoryId: alimentacao.id });

      // Cannot unarchive child while parent is archived
      await expect(unarchiveCategoryUseCase.execute({ userId, categoryId: delivery.id })).rejects.toBeInstanceOf(
        CategoryParentArchivedError,
      );

      // Unarchive root; child remains archived
      await unarchiveCategoryUseCase.execute({ userId, categoryId: alimentacao.id });
      const childAfterParentUnarchive = await cachedCategoryRepository.findByIdAndUserId(delivery.id, userId);
      expect(childAfterParentUnarchive?.isArchived).toBe(true);

      // Block delete and delete-with-merge on root while it still has an archived child
      const otherRoot = await createCategoryUseCase.execute({
        userId,
        displayName: 'Outros Gastos',
        type: CategoryType.EXPENSE,
      });

      await expect(deleteCategoryUseCase.execute({ userId, categoryId: alimentacao.id })).rejects.toBeInstanceOf(
        CategoryHasSubcategoriesError,
      );
      await expect(
        deleteCategoryWithMergeUseCase.execute({
          userId,
          categoryId: alimentacao.id,
          targetCategoryId: otherRoot.id,
        }),
      ).rejects.toBeInstanceOf(CategoryHasSubcategoriesError);

      // Unarchive child, create transaction on it, and merge child into its own parent
      await unarchiveCategoryUseCase.execute({ userId, categoryId: delivery.id });
      const txId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: delivery.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 4200,
      });

      await deleteCategoryWithMergeUseCase.execute({
        userId,
        categoryId: delivery.id,
        targetCategoryId: alimentacao.id,
      });

      const deletedChild = await dataSource!.query<CountRow[]>(
        `SELECT COUNT(*)::text AS total FROM "categories" WHERE "id" = $1`,
        [delivery.id],
      );
      expect(deletedChild).toEqual([{ total: '0' }]);

      const movedTx = await dataSource!.query<TransactionCategoryRow[]>(
        `SELECT "id", "category_id" FROM "transactions" WHERE "id" = $1`,
        [txId],
      );
      expect(movedTx).toEqual([{ id: txId, category_id: alimentacao.id }]);
    });

    it('prevents invalid hierarchy states under real concurrent archive/demote vs child creation', async () => {
      const userId = await createUserFixture('concurrency');

      const roundLabels = ['Alpha', 'Beta', 'Gamma'] as const;

      // Race 1: ArchiveCategoryUseCase(parent) vs CreateCategoryUseCase({ parentId: parent.id })
      for (const label of roundLabels) {
        const parent = await createCategoryUseCase.execute({
          userId,
          displayName: `Pai Archive ${label}`,
          type: CategoryType.EXPENSE,
        });

        const [archiveResult, createResult] = await Promise.allSettled([
          archiveCategoryUseCase.execute({ userId, categoryId: parent.id }),
          createCategoryUseCase.execute({
            userId,
            parentId: parent.id,
            displayName: `Filha Archive ${label}`,
          }),
        ]);

        const fulfilledCount = [archiveResult, createResult].filter(r => r.status === 'fulfilled').length;
        expect(fulfilledCount).toBe(1);

        if (archiveResult.status === 'rejected') {
          expect(archiveResult.reason).toBeInstanceOf(CategoryHasActiveSubcategoriesError);
        }
        if (createResult.status === 'rejected') {
          expect(createResult.reason).toBeInstanceOf(CategoryParentArchivedError);
        }

        const [dbParent] = await dataSource!.query<CategoryConcurrencyRow[]>(
          `SELECT "id", "parent_id", "is_archived" FROM "categories" WHERE "id" = $1`,
          [parent.id],
        );
        const [activeChildrenCount] = await dataSource!.query<CountRow[]>(
          `SELECT COUNT(*)::text AS total FROM "categories" WHERE "parent_id" = $1 AND "is_archived" = false`,
          [parent.id],
        );
        expect(dbParent.is_archived && Number(activeChildrenCount.total) > 0).toBe(false);
      }

      // Race 2: UpdateCategoryUseCase(parent -> otherRoot) vs CreateCategoryUseCase({ parentId: parent.id })
      const otherRoot = await createCategoryUseCase.execute({
        userId,
        displayName: 'Destino Raiz',
        type: CategoryType.EXPENSE,
      });

      for (const label of roundLabels) {
        const targetParent = await createCategoryUseCase.execute({
          userId,
          displayName: `Pai Demote ${label}`,
          type: CategoryType.EXPENSE,
        });

        const [demoteResult, createResult] = await Promise.allSettled([
          updateCategoryUseCase.execute({
            userId,
            categoryId: targetParent.id,
            patch: { parentId: otherRoot.id },
          }),
          createCategoryUseCase.execute({
            userId,
            parentId: targetParent.id,
            displayName: `Filha Demote ${label}`,
          }),
        ]);

        const fulfilledCount = [demoteResult, createResult].filter(r => r.status === 'fulfilled').length;
        expect(fulfilledCount).toBe(1);

        if (demoteResult.status === 'rejected') {
          expect(demoteResult.reason).toBeInstanceOf(CategoryHierarchyDepthExceededError);
        }
        if (createResult.status === 'rejected') {
          expect(createResult.reason).toBeInstanceOf(CategoryHierarchyDepthExceededError);
        }

        const thirdLevelRows = await dataSource!.query<CountRow[]>(
          `
            SELECT COUNT(*)::text AS total
            FROM "categories" child
            INNER JOIN "categories" parent ON parent."id" = child."parent_id"
            WHERE parent."parent_id" IS NOT NULL
          `,
        );
        expect(thirdLevelRows).toEqual([{ total: '0' }]);
      }
    });
  });

  describe('Bloco C — Filtro hierárquico em GET /transactions (ListTransactionsUseCase + TransactionRepository)', () => {
    it('includes parent, active subcategory and archived subcategory transactions by default and respects includeSubcategories=false', async () => {
      const userId = await createUserFixture('tx-hierarchy');
      const otherUserId = await createUserFixture('tx-other-user');
      const accountId = await createAccountFixture(userId);

      const alimentacao = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const delivery = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Delivery',
      });
      const restauranteAntigo = await createCategoryUseCase.execute({
        userId,
        parentId: alimentacao.id,
        displayName: 'Restaurante Antigo',
      });
      await archiveCategoryUseCase.execute({ userId, categoryId: restauranteAntigo.id });

      const transporte = await createCategoryUseCase.execute({
        userId,
        displayName: 'Transporte',
        type: CategoryType.EXPENSE,
      });

      const txRootEffectiveId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: alimentacao.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 1000,
      });
      const txRootPendingId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: alimentacao.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.PENDING,
        amountCents: 2000,
      });
      const txRootDeletedId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: alimentacao.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 9999,
        deletedAt: new Date(),
      });
      const txDeliveryEffectiveId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: delivery.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 3500,
      });
      const txArchivedChildPendingId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: restauranteAntigo.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.PENDING,
        amountCents: 4500,
      });
      const txTransporteEffectiveId = await insertTransactionFixture({
        userId,
        accountId,
        categoryId: transporte.id,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 7000,
      });

      // Default includeSubcategories (omitted -> true), grouped summary (no type filter)
      const hierarchicalGrouped = await listTransactionsUseCase.execute({
        userId,
        categoryId: alimentacao.id,
      });
      expect(hierarchicalGrouped.total).toBe(4);
      expect(hierarchicalGrouped.items.map(item => item.id)).toEqual(
        expect.arrayContaining([txRootEffectiveId, txRootPendingId, txDeliveryEffectiveId, txArchivedChildPendingId]),
      );
      expect(hierarchicalGrouped.items.map(item => item.id)).not.toContain(txRootDeletedId);
      expect(hierarchicalGrouped.items.map(item => item.id)).not.toContain(txTransporteEffectiveId);
      expect(hierarchicalGrouped.summary).toEqual({
        income: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
        expense: { pendingCents: 6500, effectiveCents: 4500, totalCents: 11000 },
        balance: { pendingDeltaCents: -6500, effectiveDeltaCents: -4500, expectedBalanceCents: -11000 },
      });

      // With type: EXPENSE (type summary)
      const hierarchicalTyped = await listTransactionsUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        type: TransactionType.EXPENSE,
      });
      expect(hierarchicalTyped.total).toBe(4);
      expect(hierarchicalTyped.summary).toEqual({
        pendingCents: 6500,
        effectiveCents: 4500,
        totalCents: 11000,
      });

      // Explicit opt-out: includeSubcategories = false
      const parentOnly = await listTransactionsUseCase.execute({
        userId,
        categoryId: alimentacao.id,
        includeSubcategories: false,
      });
      expect(parentOnly.total).toBe(2);
      expect(parentOnly.items.map(item => item.id)).toEqual(
        expect.arrayContaining([txRootEffectiveId, txRootPendingId]),
      );
      expect(parentOnly.summary).toEqual({
        income: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
        expense: { pendingCents: 2000, effectiveCents: 1000, totalCents: 3000 },
        balance: { pendingDeltaCents: -2000, effectiveDeltaCents: -1000, expectedBalanceCents: -3000 },
      });

      // Subcategory filter returns only its own transactions
      const deliveryOnly = await listTransactionsUseCase.execute({
        userId,
        categoryId: delivery.id,
      });
      expect(deliveryOnly.total).toBe(1);
      expect(deliveryOnly.items.map(item => item.id)).toEqual([txDeliveryEffectiveId]);
      expect(deliveryOnly.summary).toEqual({
        income: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
        expense: { pendingCents: 0, effectiveCents: 3500, totalCents: 3500 },
        balance: { pendingDeltaCents: 0, effectiveDeltaCents: -3500, expectedBalanceCents: -3500 },
      });

      // No categoryId with includeSubcategories=false ignores includeSubcategories and lists all eligible transactions
      const allEligible = await listTransactionsUseCase.execute({
        userId,
        includeSubcategories: false,
      });
      expect(allEligible.total).toBe(5);
      expect(allEligible.items.map(item => item.id)).toEqual(
        expect.arrayContaining([
          txRootEffectiveId,
          txRootPendingId,
          txDeliveryEffectiveId,
          txArchivedChildPendingId,
          txTransporteEffectiveId,
        ]),
      );
      expect(allEligible.summary).toEqual({
        income: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
        expense: { pendingCents: 6500, effectiveCents: 11500, totalCents: 18000 },
        balance: { pendingDeltaCents: -6500, effectiveDeltaCents: -11500, expectedBalanceCents: -18000 },
      });

      // Multi-tenancy isolation
      const crossTenantResult = await listTransactionsUseCase.execute({
        userId: otherUserId,
        categoryId: alimentacao.id,
      });
      expect(crossTenantResult.total).toBe(0);
      expect(crossTenantResult.items).toEqual([]);
    });
  });

  describe('Bloco D — Cache Redis categories:v2:*, pós-commit e rollback safety', () => {
    it('isolates v2 cache namespace, preserves parentId across serialize/hydrate, invalidates post-commit, and avoids rollback pollution', async () => {
      const userId = await createUserFixture('redis-cache');

      const root = await createCategoryUseCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });
      const sub = await createCategoryUseCase.execute({
        userId,
        parentId: root.id,
        displayName: 'Delivery',
      });

      // Plant legacy v1 keys to confirm zero interference on v2 reads and invalidation on mutations
      const legacyByIdKey = CacheKeys.categories.legacy.byId(sub.id);
      const legacyListKey = CacheKeys.categories.legacy.listByUserId(userId, false);
      const legacyListByTypeKey = CacheKeys.categories.legacy.listByUserIdAndType(userId, CategoryType.EXPENSE, false);

      await redisClient!.set(
        legacyByIdKey,
        JSON.stringify({ id: sub.id, userId, name: 'legacy-corrupted', displayName: 'Legacy' }),
      );
      await redisClient!.set(legacyListKey, JSON.stringify([{ id: sub.id, userId, name: 'legacy-list' }]));
      await redisClient!.set(
        legacyListByTypeKey,
        JSON.stringify([{ id: sub.id, userId, name: 'legacy-list-by-type' }]),
      );

      // Populate v2 cache via read methods
      const loadedById = await cachedCategoryRepository.findByIdAndUserId(sub.id, userId);
      const loadedList = await cachedCategoryRepository.listByUserId(userId, false);
      const loadedByType = await cachedCategoryRepository.listByUserIdAndType(userId, CategoryType.EXPENSE, false);

      expect(loadedById?.parentId).toBe(root.id);
      expect(loadedList.find(item => item.id === sub.id)?.parentId).toBe(root.id);
      expect(loadedByType.find(item => item.id === sub.id)?.parentId).toBe(root.id);

      const v2ByIdKey = CacheKeys.categories.byId(sub.id);
      const v2ListKey = CacheKeys.categories.listByUserId(userId, false);
      const v2ListByTypeKey = CacheKeys.categories.listByUserIdAndType(userId, CategoryType.EXPENSE, false);

      expect(v2ByIdKey).toMatch(/^categories:v2:/);
      expect(v2ListKey).toMatch(/^categories:v2:/);
      expect(v2ListByTypeKey).toMatch(/^categories:v2:/);

      const rawV2ById = await redisClient!.get(v2ByIdKey);
      expect(rawV2ById).not.toBeNull();
      expect(JSON.parse(rawV2ById!) as { parentId: string | null }).toMatchObject({ parentId: root.id });

      // Prove reads/writes never overwrite legacy v1 keys
      expect(JSON.parse((await redisClient!.get(legacyByIdKey))!) as { name: string }).toMatchObject({
        name: 'legacy-corrupted',
      });

      // Prove cache hit preserves parentId without hitting DB
      const dbFindSpy = jest.spyOn(baseCategoryRepository, 'findByIdAndUserId');
      const cachedHit = await cachedCategoryRepository.findByIdAndUserId(sub.id, userId);
      expect(cachedHit?.parentId).toBe(root.id);
      expect(dbFindSpy).not.toHaveBeenCalled();
      dbFindSpy.mockRestore();

      // Post-commit invalidation on mutation clears BOTH v2 and legacy v1 keys
      await updateCategoryUseCase.execute({
        userId,
        categoryId: sub.id,
        patch: { displayName: 'Delivery Express' },
      });

      await expect(redisClient!.exists(v2ByIdKey)).resolves.toBe(0);
      await expect(redisClient!.exists(v2ListKey)).resolves.toBe(0);
      await expect(redisClient!.exists(v2ListByTypeKey)).resolves.toBe(0);
      await expect(redisClient!.exists(legacyByIdKey)).resolves.toBe(0);
      await expect(redisClient!.exists(legacyListKey)).resolves.toBe(0);
      await expect(redisClient!.exists(legacyListByTypeKey)).resolves.toBe(0);

      const reloadedAfterMutation = await cachedCategoryRepository.findByIdAndUserId(sub.id, userId);
      const reloadedListAfterMutation = await cachedCategoryRepository.listByUserId(userId, false);
      expect(reloadedAfterMutation?.displayName).toBe('Delivery Express');
      expect(reloadedAfterMutation?.parentId).toBe(root.id);
      expect(reloadedListAfterMutation.find(item => item.id === sub.id)?.displayName).toBe('Delivery Express');

      // Deleting a category also invalidates its legacy v1 key so Code N cannot serve a deleted category after rollback
      await redisClient!.set(
        legacyByIdKey,
        JSON.stringify({ id: sub.id, userId, name: 'legacy-before-delete', displayName: 'Delivery Express' }),
      );
      await redisClient!.set(
        legacyListKey,
        JSON.stringify([{ id: sub.id, userId, name: 'legacy-list-before-delete' }]),
      );
      await redisClient!.set(
        legacyListByTypeKey,
        JSON.stringify([{ id: sub.id, userId, name: 'legacy-type-before-delete' }]),
      );

      await deleteCategoryUseCase.execute({ userId, categoryId: sub.id });

      await expect(redisClient!.exists(v2ByIdKey)).resolves.toBe(0);
      await expect(redisClient!.exists(v2ListKey)).resolves.toBe(0);
      await expect(redisClient!.exists(v2ListByTypeKey)).resolves.toBe(0);
      await expect(redisClient!.exists(legacyByIdKey)).resolves.toBe(0);
      await expect(redisClient!.exists(legacyListKey)).resolves.toBe(0);
      await expect(redisClient!.exists(legacyListByTypeKey)).resolves.toBe(0);

      // Rollback safety: saving inside a transaction that fails must NOT pollute Redis
      const rolledBackCategory = CategoryFactory.createManualCategory({
        userId,
        parentId: root.id,
        displayName: 'Categoria Abortada',
        type: CategoryType.EXPENSE,
      });

      await expect(
        dataSource!.transaction(async manager => {
          await cachedCategoryRepository.save(rolledBackCategory, { manager });
          throw new Error('Simulated failure after save');
        }),
      ).rejects.toThrow('Simulated failure after save');

      const persistedAfterRollback = await dataSource!.query<CountRow[]>(
        `SELECT COUNT(*)::text AS total FROM "categories" WHERE "id" = $1`,
        [rolledBackCategory.id],
      );
      expect(persistedAfterRollback).toEqual([{ total: '0' }]);

      await expect(redisClient!.exists(CacheKeys.categories.byId(rolledBackCategory.id))).resolves.toBe(0);

      const listAfterRollback = await cachedCategoryRepository.listByUserId(userId, false);
      expect(listAfterRollback.some(item => item.id === rolledBackCategory.id)).toBe(false);
    });
  });

  async function assertUpSchemaPresent(): Promise<void> {
    const columns = await loadCategoryColumns();
    expect(columns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          column_name: 'parent_id',
          is_nullable: 'YES',
          udt_name: 'uuid',
        }),
      ]),
    );

    const constraints = await loadCategoryConstraints();
    const fkParent = constraints.find(row => row.conname === 'FK_categories_parent');
    expect(fkParent).toBeDefined();
    expect(fkParent?.contype).toBe('f');
    expect(fkParent?.confdeltype).toBe('a');
    expect(fkParent?.definition).toContain('FOREIGN KEY (parent_id) REFERENCES categories(id)');

    const chkSelf = constraints.find(row => row.conname === 'CHK_categories_parent_not_self');
    expect(chkSelf).toBeDefined();
    expect(chkSelf?.contype).toBe('c');

    const indexes = await loadCategoryIndexes();
    const parentUserIndex = indexes.find(row => row.indexname === 'idx_categories_parent_user');
    expect(parentUserIndex).toBeDefined();
    expect(parentUserIndex?.indexdef).toMatch(/\(parent_id, user_id\)/i);
    expect(parentUserIndex?.indexdef).toMatch(/WHERE \(parent_id IS NOT NULL\)/i);

    const uniqueIndex = indexes.find(row => row.indexname === 'UQ_categories_user_type_name_not_archived');
    expect(uniqueIndex).toBeDefined();
    expect(uniqueIndex?.indexdef).toMatch(/NULLS NOT DISTINCT/i);
    expect(uniqueIndex?.indexdef).toContain('parent_id');

    const procs = await dataSource!.query<ProcRow[]>(
      `SELECT proname FROM pg_proc WHERE proname = 'validate_category_hierarchy'`,
    );
    expect(procs).toHaveLength(1);

    const triggers = await dataSource!.query<TriggerRow[]>(
      `SELECT tgname FROM pg_trigger WHERE tgname = 'trg_categories_validate_hierarchy' AND NOT tgisinternal`,
    );
    expect(triggers).toHaveLength(1);
  }

  async function loadCategoryColumns(): Promise<ColumnMetadataRow[]> {
    return dataSource!.query<ColumnMetadataRow[]>(`
      SELECT column_name, is_nullable, udt_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'categories'
      ORDER BY ordinal_position
    `);
  }

  async function loadCategoryConstraints(): Promise<ConstraintRow[]> {
    return dataSource!.query<ConstraintRow[]>(`
      SELECT
        conname,
        contype::text AS contype,
        confdeltype::text AS confdeltype,
        pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE conrelid = 'public.categories'::regclass
    `);
  }

  async function loadCategoryIndexes(): Promise<IndexRow[]> {
    return dataSource!.query<IndexRow[]>(`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'categories'
    `);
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

  async function createAccountFixture(userId: string): Promise<string> {
    const templateId = randomUUID();
    const accountId = randomUUID();

    await dataSource!.query(
      `
        INSERT INTO "account_templates" ("id", "template_type", "owner_user_id", "name", "is_active")
        VALUES ($1, 'CUSTOM', $2, 'Conta Teste', true)
      `,
      [templateId, userId],
    );
    await dataSource!.query(
      `
        INSERT INTO "accounts" ("id", "user_id", "template_id", "account_type", "name", "initial_balance_cents", "is_archived", "is_default")
        VALUES ($1, $2, $3, $4, 'Conta Principal', 0, false, true)
      `,
      [accountId, userId, templateId, AccountType.BANK],
    );

    return accountId;
  }

  async function insertTransactionFixture(params: {
    userId: string;
    accountId: string;
    categoryId: string;
    type: TransactionType;
    status: TransactionStatus;
    amountCents: number;
    date?: string;
    deletedAt?: Date | null;
  }): Promise<string> {
    const transactionId = randomUUID();
    const effectiveAt = params.status === TransactionStatus.EFFECTIVE ? new Date() : null;

    await dataSource!.query(
      `
        INSERT INTO "transactions" (
          "id", "user_id", "account_id", "category_id", "type", "status",
          "amount_cents", "date", "effective_at", "deleted_at"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `,
      [
        transactionId,
        params.userId,
        params.accountId,
        params.categoryId,
        params.type,
        params.status,
        params.amountCents.toString(),
        params.date ?? '2026-12-04',
        effectiveAt,
        params.deletedAt ?? null,
      ],
    );

    return transactionId;
  }
});
