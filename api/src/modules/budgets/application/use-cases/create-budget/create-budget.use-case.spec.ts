/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType } from '@/common/models/enums';
import {
  BudgetAlreadyExistsError,
  BudgetCategoryArchivedError,
  BudgetCategoryIneligibleError,
  BudgetCategoryNotFoundError,
  BudgetLimitBelowSubcategoriesSumError,
  BudgetParentLimitExceededError,
} from '@/modules/budgets/application/errors';
import { CreateBudgetUseCase } from '@/modules/budgets/application/use-cases/create-budget/create-budget.use-case';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { CategoryBudgetEligibilitySnapshot, CategoryBudgetLockQueryPort } from '@/modules/categories/application/ports';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm';

describe('CreateBudgetUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const rootCategoryId = '22222222-2222-4222-a222-222222222222';
  const childCategoryId = '33333333-3333-4333-a333-333333333333';
  const manager = {} as EntityManager;

  let useCase: CreateBudgetUseCase;
  let budgetRepository: jest.Mocked<IBudgetRepository>;
  let categoryBudgetLockQueryPort: jest.Mocked<CategoryBudgetLockQueryPort>;

  const buildCategorySnapshot = (
    overrides: Partial<{
      id: string;
      parentId: string | null;
      displayName: string;
      type: CategoryType;
      canBeManagedByUser: boolean;
      isArchived: boolean;
    }> = {},
  ): CategoryBudgetEligibilitySnapshot => ({
    id: overrides.id ?? rootCategoryId,
    parentId: overrides.parentId !== undefined ? overrides.parentId : null,
    displayName: overrides.displayName ?? 'Alimentação',
    type: overrides.type ?? CategoryType.EXPENSE,
    canBeManagedByUser: overrides.canBeManagedByUser ?? true,
    isArchived: overrides.isArchived ?? false,
  });

  beforeEach(async () => {
    jest.clearAllMocks();

    budgetRepository = {
      findByIdAndUserId: jest.fn(),
      findByIdAndUserIdForUpdate: jest.fn(),
      findByUserCategoryAndMonth: jest.fn().mockResolvedValue(null),
      listByUserAndMonth: jest.fn(),
      sumChildrenLimitsByParentAndMonth: jest.fn().mockResolvedValue(0),
      findParentLimitByChildCategoryAndMonth: jest.fn().mockResolvedValue(null),
      save: jest.fn((budget: Budget) => Promise.resolve(budget)),
      saveMany: jest.fn(),
      delete: jest.fn(),
    };

    categoryBudgetLockQueryPort = {
      lockCategoryWithParentForBudget: jest.fn(),
      lockCategoriesWithParentsForBudget: jest.fn(),
    };

    const dataSource = {
      transaction: jest.fn(
        async <T>(callback: (txManager: EntityManager) => Promise<T>): Promise<T> => callback(manager),
      ),
    } as unknown as DataSource;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreateBudgetUseCase,
        { provide: IBudgetRepository, useValue: budgetRepository },
        { provide: CategoryBudgetLockQueryPort, useValue: categoryBudgetLockQueryPort },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();

    useCase = module.get(CreateBudgetUseCase);
  });

  describe('execute', () => {
    it('creates a root budget when category is active EXPENSE and limit >= children sum', async () => {
      const root = buildCategorySnapshot({ id: rootCategoryId, parentId: null });
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(root);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(20000);

      const saved = await useCase.execute({
        userId,
        categoryId: rootCategoryId,
        yearMonth: '2026-12',
        limitCents: 50000,
      });

      expect(categoryBudgetLockQueryPort.lockCategoryWithParentForBudget).toHaveBeenCalledWith(rootCategoryId, userId, {
        manager,
      });
      expect(budgetRepository.save).toHaveBeenCalledWith(expect.any(Budget), { manager });
      expect(saved.categoryId).toBe(rootCategoryId);
      expect(saved.yearMonth).toBe('2026-12');
      expect(saved.limitCents).toBe(50000);
    });

    it('creates a subcategory budget locking category with parent via CategoryBudgetLockQueryPort', async () => {
      const child = buildCategorySnapshot({ id: childCategoryId, parentId: rootCategoryId });
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(child);
      budgetRepository.findParentLimitByChildCategoryAndMonth.mockResolvedValue(50000);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(30000);

      const saved = await useCase.execute({
        userId,
        categoryId: childCategoryId,
        yearMonth: '2026-12',
        limitCents: 20000,
      });

      expect(categoryBudgetLockQueryPort.lockCategoryWithParentForBudget).toHaveBeenCalledWith(
        childCategoryId,
        userId,
        { manager },
      );
      expect(budgetRepository.findParentLimitByChildCategoryAndMonth).toHaveBeenCalledWith(
        userId,
        rootCategoryId,
        '2026-12',
        { manager },
      );
      expect(saved.limitCents).toBe(20000);
    });

    it('rejects invalid yearMonth or limitCents with InvalidBudgetError', async () => {
      await expect(
        useCase.execute({
          userId,
          categoryId: rootCategoryId,
          yearMonth: '0000-01',
          limitCents: 10000,
        }),
      ).rejects.toThrow(InvalidBudgetError);

      await expect(
        useCase.execute({
          userId,
          categoryId: rootCategoryId,
          yearMonth: '2026-12',
          limitCents: 0,
        }),
      ).rejects.toThrow(InvalidBudgetError);
    });

    it('throws BudgetCategoryNotFoundError when category does not exist for user', async () => {
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(null);

      await expect(
        useCase.execute({
          userId,
          categoryId: rootCategoryId,
          yearMonth: '2026-12',
          limitCents: 10000,
        }),
      ).rejects.toThrow(BudgetCategoryNotFoundError);
    });

    it('throws BudgetCategoryIneligibleError for non-EXPENSE or non-user-managed categories', async () => {
      const incomeCat = buildCategorySnapshot({ type: CategoryType.INCOME });
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(incomeCat);

      await expect(
        useCase.execute({
          userId,
          categoryId: rootCategoryId,
          yearMonth: '2026-12',
          limitCents: 10000,
        }),
      ).rejects.toThrow(BudgetCategoryIneligibleError);

      const sysCat = buildCategorySnapshot({ canBeManagedByUser: false });
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(sysCat);

      await expect(
        useCase.execute({
          userId,
          categoryId: rootCategoryId,
          yearMonth: '2026-12',
          limitCents: 10000,
        }),
      ).rejects.toThrow(BudgetCategoryIneligibleError);
    });

    it('throws BudgetCategoryArchivedError when category is archived', async () => {
      const archived = buildCategorySnapshot({ isArchived: true });
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(archived);

      await expect(
        useCase.execute({
          userId,
          categoryId: rootCategoryId,
          yearMonth: '2026-12',
          limitCents: 10000,
        }),
      ).rejects.toThrow(BudgetCategoryArchivedError);
    });

    it('throws BudgetAlreadyExistsError when budget already exists in month or unique constraint fires', async () => {
      const root = buildCategorySnapshot();
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(root);
      budgetRepository.findByUserCategoryAndMonth.mockResolvedValue(
        Budget.create({ userId, categoryId: rootCategoryId, yearMonth: '2026-12', limitCents: 10000 }, 'b1'),
      );

      await expect(
        useCase.execute({
          userId,
          categoryId: rootCategoryId,
          yearMonth: '2026-12',
          limitCents: 10000,
        }),
      ).rejects.toThrow(BudgetAlreadyExistsError);

      budgetRepository.findByUserCategoryAndMonth.mockResolvedValue(null);
      const driverError = Object.assign(new Error('duplicate key value'), {
        code: '23505',
        constraint: 'UQ_budgets_user_category_month',
      });
      budgetRepository.save.mockRejectedValue(new QueryFailedError('INSERT', [], driverError));

      await expect(
        useCase.execute({
          userId,
          categoryId: rootCategoryId,
          yearMonth: '2026-12',
          limitCents: 10000,
        }),
      ).rejects.toThrow(BudgetAlreadyExistsError);
    });

    it('throws BudgetLimitBelowSubcategoriesSumError with exact details when root limit < children sum', async () => {
      const root = buildCategorySnapshot({ id: rootCategoryId, parentId: null });
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(root);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(60000);

      await expect(
        useCase.execute({
          userId,
          categoryId: rootCategoryId,
          yearMonth: '2026-12',
          limitCents: 45000,
        }),
      ).rejects.toMatchObject({
        constructor: BudgetLimitBelowSubcategoriesSumError,
        details: {
          childrenSumCents: 60000,
          requestedLimitCents: 45000,
          deficitCents: 15000,
        },
      });
    });

    it('throws BudgetParentLimitExceededError with exact details when child + siblings > parent limit', async () => {
      const child = buildCategorySnapshot({ id: childCategoryId, parentId: rootCategoryId });
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(child);
      budgetRepository.findParentLimitByChildCategoryAndMonth.mockResolvedValue(50000);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(35000);

      await expect(
        useCase.execute({
          userId,
          categoryId: childCategoryId,
          yearMonth: '2026-12',
          limitCents: 20000,
        }),
      ).rejects.toMatchObject({
        constructor: BudgetParentLimitExceededError,
        details: {
          parentCategoryId: rootCategoryId,
          parentLimitCents: 50000,
          currentChildrenSumCents: 35000,
          requestedLimitCents: 20000,
          availableForChildrenCents: 15000,
        },
      });
    });

    it('uses exact BigInt comparison near Number.MAX_SAFE_INTEGER for hierarchy limit validation', async () => {
      const child = buildCategorySnapshot({ id: childCategoryId, parentId: rootCategoryId });
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(child);
      budgetRepository.findParentLimitByChildCategoryAndMonth.mockResolvedValue(Number.MAX_SAFE_INTEGER);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(Number.MAX_SAFE_INTEGER - 1);

      await expect(
        useCase.execute({
          userId,
          categoryId: childCategoryId,
          yearMonth: '2026-12',
          limitCents: 2,
        }),
      ).rejects.toMatchObject({
        constructor: BudgetParentLimitExceededError,
        details: {
          parentLimitCents: Number.MAX_SAFE_INTEGER,
          currentChildrenSumCents: Number.MAX_SAFE_INTEGER - 1,
          requestedLimitCents: 2,
          availableForChildrenCents: 1,
        },
      });

      const exactSaved = await useCase.execute({
        userId,
        categoryId: childCategoryId,
        yearMonth: '2026-12',
        limitCents: 1,
      });

      expect(exactSaved.limitCents).toBe(1);
    });
  });
});
