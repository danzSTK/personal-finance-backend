import { TRANSACTION_AMOUNT_CENTS_MAX } from '@/common/models/constants';
import {
  AccountType,
  CategoryType,
  TransactionDirection,
  TransactionStatus,
  TransactionType,
  UserStatus,
} from '@/common/models/enums';
import { toDateOnly } from '@/common/utils/date-only';
import { ENTITIES } from '@/config/entities';
import { AccountBalanceLockAdapter } from '@/modules/accounts/infrastructure/adapters/account-balance-lock.adapter';
import { AccountBalanceQueryAdapter } from '@/modules/accounts/infrastructure/adapters/account-balance-query.adapter';
import { AccountBalanceRepository } from '@/modules/accounts/infrastructure/persistence/account-balance.repository';
import { AccountOrmEntity } from '@/modules/accounts/infrastructure/persistence/account.entity';
import { AccountRepository } from '@/modules/accounts/infrastructure/persistence/account.repository';
import { BudgetCategoryLifecycleAdapter } from '@/modules/budgets/infrastructure/adapters/budget-category-lifecycle.adapter';
import { BudgetOverviewQueryRepository } from '@/modules/budgets/infrastructure/persistence/budget-overview-query.repository';
import { BudgetRepository } from '@/modules/budgets/infrastructure/persistence/budget.repository';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';
import { CategoryRepository } from '@/modules/categories/infrastructure/persistence/category.repository';
import { CategoryOrmEntity } from '@/modules/categories/infrastructure/persistence/model/category.entity';
import { FiscalNoteTransactionLifecyclePort } from '@/modules/fiscal-notes/application/ports';
import { AccountAmountLimitExceededError } from '@/modules/transactions/application/errors';
import { AccountVolumeLimitService } from '@/modules/transactions/application/services/account-volume-limit.service';
import { TransactionReferenceValidator } from '@/modules/transactions/application/services/transaction-reference-validator.service';
import { ConfirmTransactionUseCase } from '@/modules/transactions/application/use-cases/confirm-transaction/confirm-transaction.use-case';
import { CreateBalanceAdjustmentUseCase } from '@/modules/transactions/application/use-cases/create-balance-adjustment/create-balance-adjustment.use-case';
import { CreateTransactionUseCase } from '@/modules/transactions/application/use-cases/create-transaction/create-transaction.use-case';
import { UpdateTransactionUseCase } from '@/modules/transactions/application/use-cases/update-transaction/update-transaction.use-case';
import { TransactionAttachmentOrmEntity } from '@/modules/transactions/infrastructure/persistence/transaction-attachment-orm.entity';
import { TransactionAttachmentRepository } from '@/modules/transactions/infrastructure/persistence/transaction-attachment.repository';
import { TransactionOrmEntity } from '@/modules/transactions/infrastructure/persistence/transaction-orm.entity';
import { TransactionRepository } from '@/modules/transactions/infrastructure/persistence/transaction.repository';
import { AggregateAmountOutOfRangeError } from '@/shared/application';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

interface CountRow {
  total: string;
}

interface AmountRow {
  amount_cents: string;
}

describe('Transactions account amount limits PostgreSQL 16 integration', () => {
  const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
  const HALF_OVER_BIGINT = 5_000_000_000_000_000_000n; // 2x = 10^19 > 2^63 - 1 (9223372036854775807)
  const date = toDateOnly('2026-12-03');

  let postgres: StartedPostgreSqlContainer | undefined;
  let dataSource: DataSource | undefined;

  let accountBalanceRepository: AccountBalanceRepository;
  let transactionRepository: TransactionRepository;
  let budgetOverviewQueryRepository: BudgetOverviewQueryRepository;
  let budgetRepository: BudgetRepository;
  let budgetCategoryLifecycleAdapter: BudgetCategoryLifecycleAdapter;
  let createTransactionUseCase: CreateTransactionUseCase;
  let updateTransactionUseCase: UpdateTransactionUseCase;
  let confirmTransactionUseCase: ConfirmTransactionUseCase;
  let createBalanceAdjustmentUseCase: CreateBalanceAdjustmentUseCase;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('danfy_amount_limits_integration')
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

    const accountRepository = new AccountRepository(dataSource.getRepository(AccountOrmEntity));
    const categoryRepository = new CategoryRepository(dataSource.getRepository(CategoryOrmEntity));
    transactionRepository = new TransactionRepository(dataSource.getRepository(TransactionOrmEntity));
    const attachmentRepository = new TransactionAttachmentRepository(
      dataSource.getRepository(TransactionAttachmentOrmEntity),
    );
    accountBalanceRepository = new AccountBalanceRepository(dataSource);
    budgetOverviewQueryRepository = new BudgetOverviewQueryRepository(dataSource);
    budgetRepository = new BudgetRepository(dataSource.getRepository(BudgetOrmEntity));
    budgetCategoryLifecycleAdapter = new BudgetCategoryLifecycleAdapter();
    const accountBalanceQueryAdapter = new AccountBalanceQueryAdapter(accountBalanceRepository);
    const accountBalanceLockAdapter = new AccountBalanceLockAdapter(accountRepository);
    const referenceValidator = new TransactionReferenceValidator(accountRepository, categoryRepository);
    const accountVolumeLimitService = new AccountVolumeLimitService(accountBalanceQueryAdapter);
    const fiscalNoteLifecyclePort = {
      hasActiveByTransactionId: () => Promise.resolve(false),
    } as unknown as FiscalNoteTransactionLifecyclePort;

    createTransactionUseCase = new CreateTransactionUseCase(
      dataSource,
      transactionRepository,
      accountBalanceLockAdapter,
      referenceValidator,
      accountVolumeLimitService,
    );
    updateTransactionUseCase = new UpdateTransactionUseCase(
      dataSource,
      transactionRepository,
      attachmentRepository,
      accountBalanceLockAdapter,
      referenceValidator,
      fiscalNoteLifecyclePort,
      accountVolumeLimitService,
    );
    confirmTransactionUseCase = new ConfirmTransactionUseCase(
      dataSource,
      transactionRepository,
      attachmentRepository,
      accountBalanceLockAdapter,
      referenceValidator,
      fiscalNoteLifecyclePort,
      accountVolumeLimitService,
    );
    createBalanceAdjustmentUseCase = new CreateBalanceAdjustmentUseCase(
      dataSource,
      transactionRepository,
      accountBalanceQueryAdapter,
      accountBalanceLockAdapter,
      referenceValidator,
      accountVolumeLimitService,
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
    await dataSource!.query(
      'TRUNCATE TABLE "transactions", "categories", "accounts", "account_templates", "users" CASCADE',
    );
  });

  describe('getVolumes', () => {
    it('sums initial balance plus every non-deleted movement of any status/type, including both transfer legs', async () => {
      const userId = await createUserFixture();
      const accountA = await createAccountFixture(userId, 10);
      const accountB = await createAccountFixture(userId, 1000);
      const { expenseCategoryId, transferCategoryId } = await createCategoriesFixture(userId);

      await insertTransaction({ userId, accountId: accountA, categoryId: expenseCategoryId, amount: 5n });
      const excluded = await insertTransaction({
        userId,
        accountId: accountA,
        categoryId: expenseCategoryId,
        amount: 100n,
        status: TransactionStatus.EFFECTIVE,
      });
      await insertTransaction({
        userId,
        accountId: accountA,
        categoryId: expenseCategoryId,
        amount: 9999n,
        deletedAt: new Date('2026-12-04T00:00:00.000Z'),
      });
      await insertTransaction({
        userId,
        accountId: accountA,
        destinationAccountId: accountB,
        categoryId: transferCategoryId,
        type: TransactionType.TRANSFER,
        amount: 7n,
        status: TransactionStatus.EFFECTIVE,
      });
      await insertTransaction({
        userId,
        accountId: accountB,
        destinationAccountId: accountA,
        categoryId: transferCategoryId,
        type: TransactionType.TRANSFER,
        amount: 3n,
        status: TransactionStatus.PENDING,
      });

      const volumes = await accountBalanceRepository.getVolumes({ userId, accountIds: [accountA, accountB] });
      const byAccount = new Map(volumes.map(volume => [volume.accountId, volume.volumeCents]));

      expect(byAccount.get(accountA)).toBe(10n + 5n + 100n + 7n + 3n);
      expect(byAccount.get(accountB)).toBe(1000n + 7n + 3n);

      const withExclusion = await accountBalanceRepository.getVolumes({
        userId,
        accountIds: [accountA],
        excludeTransactionId: excluded,
      });
      expect(withExclusion).toEqual([{ accountId: accountA, volumeCents: 10n + 5n + 7n + 3n }]);
    });

    it('ignores accounts of other users and returns volumes beyond Number.MAX_SAFE_INTEGER exactly', async () => {
      const userId = await createUserFixture();
      const otherUserId = await createUserFixture();
      const accountId = await createAccountFixture(userId, 0);
      const { incomeCategoryId } = await createCategoriesFixture(userId);
      await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE,
      });
      await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE,
      });

      await expect(
        accountBalanceRepository.getVolumes({ userId: otherUserId, accountIds: [accountId] }),
      ).resolves.toEqual([]);
      await expect(accountBalanceRepository.getVolumes({ userId, accountIds: [accountId] })).resolves.toEqual([
        { accountId, volumeCents: MAX_SAFE * 2n },
      ]);
    });
  });

  describe('create transaction', () => {
    it('accepts a creation that lands exactly on Number.MAX_SAFE_INTEGER and rejects the next cent without persisting', async () => {
      const userId = await createUserFixture();
      const accountId = await createAccountFixture(userId, 1000);
      const { incomeCategoryId } = await createCategoriesFixture(userId);
      await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE - 1000n - 100n,
      });

      await createTransactionUseCase.execute({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        status: TransactionStatus.PENDING,
        amountCents: 100,
        date,
      });
      expect(await countTransactions(accountId)).toBe(2);

      await expect(
        createTransactionUseCase.execute({
          userId,
          accountId,
          categoryId: incomeCategoryId,
          type: TransactionType.INCOME,
          status: TransactionStatus.EFFECTIVE,
          amountCents: 1,
          date,
        }),
      ).rejects.toThrow(AccountAmountLimitExceededError);
      expect(await countTransactions(accountId)).toBe(2);
    });

    it('rejects a transfer when only the destination account would overflow and persists nothing', async () => {
      const userId = await createUserFixture();
      const origin = await createAccountFixture(userId, 0);
      const destination = await createAccountFixture(userId, 0);
      const { incomeCategoryId } = await createCategoriesFixture(userId);
      await insertTransaction({
        userId,
        accountId: destination,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE - 10n,
      });

      await expect(
        createTransactionUseCase.execute({
          userId,
          accountId: origin,
          destinationAccountId: destination,
          type: TransactionType.TRANSFER,
          status: TransactionStatus.EFFECTIVE,
          amountCents: 11,
          date,
        }),
      ).rejects.toThrow(AccountAmountLimitExceededError);

      expect(await countTransactions(origin)).toBe(0);
      expect(await countTransactions(destination)).toBe(1);
    });

    it('serializes concurrent creations through the account lock so only the one that fits is persisted', async () => {
      const userId = await createUserFixture();
      const accountId = await createAccountFixture(userId, 0);
      const { incomeCategoryId } = await createCategoriesFixture(userId);
      await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE - 100n,
      });

      const results = await Promise.allSettled(
        [1, 2].map(() =>
          createTransactionUseCase.execute({
            userId,
            accountId,
            categoryId: incomeCategoryId,
            type: TransactionType.INCOME,
            status: TransactionStatus.PENDING,
            amountCents: 60,
            date,
          }),
        ),
      );

      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBeInstanceOf(AccountAmountLimitExceededError);
      expect(await countTransactions(accountId)).toBe(2);
    });
  });

  describe('update and confirm', () => {
    it('rejects an amount increase and an account move that overflow, leaving the stored row untouched', async () => {
      const userId = await createUserFixture();
      const accountId = await createAccountFixture(userId, 0);
      const fullAccountId = await createAccountFixture(userId, 0);
      const { incomeCategoryId } = await createCategoriesFixture(userId);
      await insertTransaction({
        userId,
        accountId: fullAccountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE - 50n,
      });
      const transactionId = await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: 100n,
      });

      await expect(
        updateTransactionUseCase.execute({ userId, transactionId, patch: { accountId: fullAccountId } }),
      ).rejects.toThrow(AccountAmountLimitExceededError);

      await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE - 150n,
      });
      await expect(
        updateTransactionUseCase.execute({ userId, transactionId, patch: { amountCents: 151 } }),
      ).rejects.toThrow(AccountAmountLimitExceededError);

      await expect(readTransaction(transactionId)).resolves.toEqual({ account_id: accountId, amount_cents: '100' });

      const updated = await updateTransactionUseCase.execute({ userId, transactionId, patch: { amountCents: 150 } });
      expect(updated.amountCents).toBe(150);
    });

    it('keeps volume-neutral and volume-reducing edits working on a legacy account already above the limit', async () => {
      const userId = await createUserFixture();
      const accountId = await createAccountFixture(userId, 0);
      const { incomeCategoryId } = await createCategoriesFixture(userId);
      const legacyHugeId = await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE,
      });
      await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE,
      });
      const regularId = await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: 100n,
      });

      const renamed = await updateTransactionUseCase.execute({
        userId,
        transactionId: regularId,
        patch: { description: 'ajuste' },
      });
      expect(renamed.description).toBe('ajuste');

      const reduced = await updateTransactionUseCase.execute({
        userId,
        transactionId: regularId,
        patch: { amountCents: 50 },
      });
      expect(reduced.amountCents).toBe(50);

      const renamedLegacy = await updateTransactionUseCase.execute({
        userId,
        transactionId: legacyHugeId,
        patch: { description: 'legado editado' },
      });
      expect(renamedLegacy.description).toBe('legado editado');
      expect(renamedLegacy.amountCents).toBe(Number.MAX_SAFE_INTEGER);

      const shrunk = await updateTransactionUseCase.execute({
        userId,
        transactionId: legacyHugeId,
        patch: { amountCents: TRANSACTION_AMOUNT_CENTS_MAX },
      });
      expect(shrunk.amountCents).toBe(TRANSACTION_AMOUNT_CENTS_MAX);

      await expect(
        updateTransactionUseCase.execute({ userId, transactionId: regularId, patch: { amountCents: 51 } }),
      ).rejects.toThrow(AccountAmountLimitExceededError);
    });

    it('confirm without patch never checks the volume, while a confirm patch that increases it is rejected', async () => {
      const userId = await createUserFixture();
      const fullAccountId = await createAccountFixture(userId, 0);
      const emptyAccountId = await createAccountFixture(userId, 0);
      const { incomeCategoryId } = await createCategoriesFixture(userId);
      await insertTransaction({
        userId,
        accountId: fullAccountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE - 300n,
      });
      const atLimitId = await insertTransaction({
        userId,
        accountId: fullAccountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: 300n,
      });
      const movableId = await insertTransaction({
        userId,
        accountId: emptyAccountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: 1n,
      });

      const confirmed = await confirmTransactionUseCase.execute({ userId, transactionId: atLimitId });
      expect(confirmed.status).toBe(TransactionStatus.EFFECTIVE);

      await expect(
        confirmTransactionUseCase.execute({ userId, transactionId: movableId, patch: { accountId: fullAccountId } }),
      ).rejects.toThrow(AccountAmountLimitExceededError);
      await expect(readTransaction(movableId)).resolves.toEqual({ account_id: emptyAccountId, amount_cents: '1' });
    });
  });

  describe('balance adjustment', () => {
    it('rejects an adjustment whose amount would exceed the volume headroom and accepts one that fits', async () => {
      const userId = await createUserFixture();
      const accountId = await createAccountFixture(userId, 1000);
      const { incomeCategoryId } = await createCategoriesFixture(userId);
      // PENDING não altera o saldo atual (1000), mas consome volume: sobram 50 centavos.
      await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        amount: MAX_SAFE - 1000n - 50n,
        status: TransactionStatus.PENDING,
      });

      await expect(
        createBalanceAdjustmentUseCase.execute({ userId, accountId, targetBalanceCents: 1100, date }),
      ).rejects.toThrow(AccountAmountLimitExceededError);
      expect(await countTransactions(accountId)).toBe(1);

      const adjustment = await createBalanceAdjustmentUseCase.execute({
        userId,
        accountId,
        targetBalanceCents: 1040,
        date,
      });
      expect(adjustment.amountCents).toBe(40);
      expect(adjustment.direction).toBe(TransactionDirection.INCREASE);
    });
  });

  describe('aggregate overflow on read paths', () => {
    it('raises the typed aggregate error (not a generic Error) from account balances and the transaction list summary', async () => {
      const userId = await createUserFixture();
      const accountId = await createAccountFixture(userId, 0);
      const { incomeCategoryId } = await createCategoriesFixture(userId);
      for (let index = 0; index < 2; index += 1) {
        await insertTransaction({
          userId,
          accountId,
          categoryId: incomeCategoryId,
          type: TransactionType.INCOME,
          status: TransactionStatus.EFFECTIVE,
          amount: MAX_SAFE,
        });
      }

      await expect(accountBalanceRepository.getSummaries({ userId, accountIds: [accountId] })).rejects.toBeInstanceOf(
        AggregateAmountOutOfRangeError,
      );
      await expect(accountBalanceRepository.getUserSummary({ userId })).rejects.toBeInstanceOf(
        AggregateAmountOutOfRangeError,
      );
      await expect(
        transactionRepository.list({
          userId,
          page: 1,
          limit: 20,
          sort: 'date:desc',
          type: TransactionType.INCOME,
        }),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);
    });

    it('avoids PostgreSQL 22003 bigint overflow and raises AggregateAmountOutOfRangeError when sums exceed 2^63 - 1', async () => {
      const userId = await createUserFixture();
      const accountA = await createAccountFixture(userId, HALF_OVER_BIGINT);
      const accountB = await createAccountFixture(userId, HALF_OVER_BIGINT);
      const { expenseCategoryId, incomeCategoryId } = await createCategoriesFixture(userId);

      // 2 accounts with 5e18 initial_balance_cents each => 1e19 > 2^63 - 1 (9223372036854775807)
      await expect(accountBalanceRepository.getUserSummary({ userId })).rejects.toBeInstanceOf(
        AggregateAmountOutOfRangeError,
      );
      await expect(accountBalanceRepository.getUserSummary({ userId, projectedUntil: date })).rejects.toBeInstanceOf(
        AggregateAmountOutOfRangeError,
      );
      await expect(
        budgetOverviewQueryRepository.getOperationalCashSnapshot(userId, '2026-12-31'),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);

      // Single account balance + movement > 2^63 - 1, and transaction list summaries > 2^63 - 1
      await insertTransaction({
        userId,
        accountId: accountA,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        status: TransactionStatus.EFFECTIVE,
        amount: HALF_OVER_BIGINT,
      });
      await insertTransaction({
        userId,
        accountId: accountB,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        status: TransactionStatus.EFFECTIVE,
        amount: HALF_OVER_BIGINT,
      });

      await expect(accountBalanceRepository.getSummaries({ userId, accountIds: [accountA] })).rejects.toBeInstanceOf(
        AggregateAmountOutOfRangeError,
      );
      await expect(
        accountBalanceRepository.getSummaries({ userId, accountIds: [accountA], projectedUntil: date }),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);
      await expect(
        transactionRepository.list({
          userId,
          page: 1,
          limit: 20,
          sort: 'date:desc',
          type: TransactionType.INCOME,
        }),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);
      await expect(
        transactionRepository.list({
          userId,
          page: 1,
          limit: 20,
          sort: 'date:desc',
        }),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);

      // Budget monthly consumption and future pending snapshot > 2^63 - 1
      for (let index = 0; index < 2; index += 1) {
        await insertTransaction({
          userId,
          accountId: accountA,
          categoryId: expenseCategoryId,
          type: TransactionType.EXPENSE,
          status: TransactionStatus.EFFECTIVE,
          amount: HALF_OVER_BIGINT,
        });
        await insertTransaction({
          userId,
          accountId: accountA,
          categoryId: expenseCategoryId,
          type: TransactionType.EXPENSE,
          status: TransactionStatus.PENDING,
          amount: HALF_OVER_BIGINT,
        });
      }

      await expect(
        budgetOverviewQueryRepository.listCategoryMonthlyConsumption({
          userId,
          monthStart: '2026-12-01',
          monthEnd: '2026-12-31',
          budgetedCategoryIds: [expenseCategoryId],
          budgetedRootCategoryIds: [expenseCategoryId],
        }),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);
      await expect(
        budgetOverviewQueryRepository.getFuturePendingSnapshot({
          userId,
          monthStart: '2026-12-01',
          monthEnd: '2026-12-31',
        }),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);

      // Budget children sum and Case B (root without parent budget, children sum = 1e19 > 2^63 - 1)
      const targetRootId = await insertCategory(userId, 'raiz-sem-orcamento', CategoryType.EXPENSE, false);
      const rootChildOneId = await insertCategory(userId, 'raiz-filho-um', CategoryType.EXPENSE, false, targetRootId);
      const rootChildTwoId = await insertCategory(userId, 'raiz-filho-dois', CategoryType.EXPENSE, false, targetRootId);
      const movedCategoryId = await insertCategory(userId, 'movida', CategoryType.EXPENSE, false);

      await insertBudget(userId, rootChildOneId, '2026-12', HALF_OVER_BIGINT);
      await insertBudget(userId, rootChildTwoId, '2026-12', HALF_OVER_BIGINT);
      await insertBudget(userId, movedCategoryId, '2026-12', HALF_OVER_BIGINT);

      await expect(
        budgetRepository.sumChildrenLimitsByParentAndMonth(userId, targetRootId, '2026-12'),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);

      await expect(
        budgetCategoryLifecycleAdapter.validateAndMoveBudgetsForMerge(
          {
            userId,
            sourceCategoryId: movedCategoryId,
            targetCategoryId: targetRootId,
            targetParentId: null,
          },
          { manager: dataSource!.manager },
        ),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);

      // Case A & validateMoveParentForBudgets: parent limit 6e18 >= existing child 5e18,
      // but adding moved category (5e18) projects 1e19 > 2^63 - 1
      const parentCategoryId = await insertCategory(userId, 'pai', CategoryType.EXPENSE, false);
      const childOneId = await insertCategory(userId, 'filho-um', CategoryType.EXPENSE, false, parentCategoryId);
      const targetSiblingId = await insertCategory(userId, 'irmao-alvo', CategoryType.EXPENSE, false, parentCategoryId);

      await insertBudget(userId, parentCategoryId, '2026-12', 6_000_000_000_000_000_000n);
      await insertBudget(userId, childOneId, '2026-12', HALF_OVER_BIGINT);

      await expect(
        budgetCategoryLifecycleAdapter.validateAndMoveBudgetsForMerge(
          {
            userId,
            sourceCategoryId: movedCategoryId,
            targetCategoryId: targetSiblingId,
            targetParentId: parentCategoryId,
          },
          { manager: dataSource!.manager },
        ),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);

      await expect(
        budgetCategoryLifecycleAdapter.validateMoveParentForBudgets(
          {
            userId,
            categoryId: movedCategoryId,
            newParentId: parentCategoryId,
          },
          { manager: dataSource!.manager },
        ),
      ).rejects.toBeInstanceOf(AggregateAmountOutOfRangeError);
    });

    it('returns exact scale-0 integer cents from numeric aggregations in the safe range', async () => {
      const userId = await createUserFixture();
      const accountId = await createAccountFixture(userId, 1500);
      const { expenseCategoryId, incomeCategoryId } = await createCategoriesFixture(userId);
      await insertTransaction({
        userId,
        accountId,
        categoryId: incomeCategoryId,
        type: TransactionType.INCOME,
        status: TransactionStatus.EFFECTIVE,
        amount: 2500n,
      });
      await insertTransaction({
        userId,
        accountId,
        categoryId: expenseCategoryId,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.PENDING,
        amount: 400n,
      });

      const summaries = await accountBalanceRepository.getSummaries({
        userId,
        accountIds: [accountId],
        projectedUntil: date,
      });
      expect(summaries).toEqual([{ accountId, currentCents: 4000, projectedCents: 3600, projectedUntil: date }]);

      const userSummary = await accountBalanceRepository.getUserSummary({ userId, projectedUntil: date });
      expect(userSummary).toEqual({ currentCents: 4000, projectedCents: 3600, projectedUntil: date });

      const listOutput = await transactionRepository.list({
        userId,
        page: 1,
        limit: 20,
        sort: 'date:desc',
      });
      expect(listOutput.summary).toEqual({
        income: { pendingCents: 0, effectiveCents: 2500, totalCents: 2500 },
        expense: { pendingCents: 400, effectiveCents: 0, totalCents: 400 },
        balance: { pendingDeltaCents: -400, effectiveDeltaCents: 2500, expectedBalanceCents: 2100 },
      });

      const cashSnapshot = await budgetOverviewQueryRepository.getOperationalCashSnapshot(userId, '2026-12-31');
      expect(cashSnapshot).toEqual({
        operationalBalanceCents: 4000,
        reserveBalanceCents: 0,
        pendingExpensesCents: 400,
        pendingIncomeCents: 0,
      });
    });
  });

  async function createUserFixture(): Promise<string> {
    const userId = randomUUID();
    await dataSource!.query(
      `INSERT INTO "users" ("id", "email", "status", "credential_version") VALUES ($1, $2, $3, 1)`,
      [userId, `amount-limits-${userId}@example.com`, UserStatus.ACTIVE],
    );
    return userId;
  }

  async function createAccountFixture(userId: string, initialBalanceCents: number | bigint): Promise<string> {
    const templateId = randomUUID();
    const accountId = randomUUID();
    await dataSource!.query(
      `INSERT INTO "account_templates" ("id", "template_type", "owner_user_id", "name", "is_active")
       VALUES ($1, 'CUSTOM', $2, $3, true)`,
      [templateId, userId, `Template ${accountId}`],
    );
    await dataSource!.query(
      `INSERT INTO "accounts" (
         "id", "user_id", "template_id", "account_type", "name", "initial_balance_cents",
         "include_in_total", "is_archived", "is_default"
       ) VALUES ($1, $2, $3, $4, $5, $6, true, false, false)`,
      [accountId, userId, templateId, AccountType.BANK, `Conta ${accountId}`, initialBalanceCents.toString()],
    );
    return accountId;
  }

  async function createCategoriesFixture(userId: string): Promise<{
    expenseCategoryId: string;
    incomeCategoryId: string;
    transferCategoryId: string;
  }> {
    const expenseCategoryId = await insertCategory(userId, 'despesa', CategoryType.EXPENSE, false);
    const incomeCategoryId = await insertCategory(userId, 'receita', CategoryType.INCOME, false);
    const transferCategoryId = await insertCategory(userId, 'transferencia', CategoryType.TRANSFER, true);
    await insertCategory(userId, 'ajuste', CategoryType.ADJUSTMENT, true);
    return { expenseCategoryId, incomeCategoryId, transferCategoryId };
  }

  async function insertCategory(
    userId: string,
    name: string,
    type: CategoryType,
    isSystem: boolean,
    parentId: string | null = null,
  ): Promise<string> {
    const categoryId = randomUUID();
    await dataSource!.query(
      `INSERT INTO "categories" ("id", "user_id", "name", "display_name", "type", "is_system", "is_archived", "parent_id")
       VALUES ($1, $2, $3, $4, $5, $6, false, $7)`,
      [categoryId, userId, name, name, type, isSystem, parentId],
    );
    return categoryId;
  }

  async function insertBudget(
    userId: string,
    categoryId: string,
    yearMonth: string,
    limitCents: bigint,
  ): Promise<string> {
    const budgetId = randomUUID();
    await dataSource!.query(
      `INSERT INTO "budgets" ("id", "user_id", "category_id", "year_month", "limit_cents")
       VALUES ($1, $2, $3, $4, $5)`,
      [budgetId, userId, categoryId, yearMonth, limitCents.toString()],
    );
    return budgetId;
  }

  /** Insere direto no banco: o `CHECK` só exige `amount_cents > 0`, então é possível simular volume legado acima do teto. */
  async function insertTransaction(params: {
    userId: string;
    accountId: string;
    destinationAccountId?: string;
    categoryId: string;
    type?: TransactionType;
    status?: TransactionStatus;
    amount: bigint;
    deletedAt?: Date;
  }): Promise<string> {
    const transactionId = randomUUID();
    const status = params.status ?? TransactionStatus.PENDING;
    await dataSource!.query(
      `INSERT INTO "transactions" (
         "id", "user_id", "account_id", "destination_account_id", "category_id",
         "type", "status", "amount_cents", "date", "effective_at", "deleted_at"
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '2026-12-03', $9, $10)`,
      [
        transactionId,
        params.userId,
        params.accountId,
        params.destinationAccountId ?? null,
        params.categoryId,
        params.type ?? TransactionType.EXPENSE,
        status,
        params.amount.toString(),
        status === TransactionStatus.EFFECTIVE ? new Date('2026-12-03T12:00:00.000Z') : null,
        params.deletedAt ?? null,
      ],
    );
    return transactionId;
  }

  async function countTransactions(accountId: string): Promise<number> {
    const rows = await dataSource!.query<CountRow[]>(
      `SELECT COUNT(*)::text AS total FROM "transactions" WHERE "account_id" = $1`,
      [accountId],
    );
    return Number(rows[0].total);
  }

  async function readTransaction(transactionId: string): Promise<AmountRow & { account_id: string }> {
    const rows = await dataSource!.query<Array<AmountRow & { account_id: string }>>(
      `SELECT "account_id", "amount_cents"::text AS "amount_cents" FROM "transactions" WHERE "id" = $1`,
      [transactionId],
    );
    return rows[0];
  }
});
