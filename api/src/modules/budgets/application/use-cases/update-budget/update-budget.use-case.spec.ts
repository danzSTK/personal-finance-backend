/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType } from '@/common/models/enums';
import {
  BudgetCategoryArchivedError,
  BudgetCategoryIneligibleError,
  BudgetCategoryNotFoundError,
  BudgetLimitBelowSubcategoriesSumError,
  BudgetNotFoundError,
  BudgetParentLimitExceededError,
} from '@/modules/budgets/application/errors';
import { UpdateBudgetUseCase } from '@/modules/budgets/application/use-cases/update-budget/update-budget.use-case';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { CategoryBudgetEligibilitySnapshot, CategoryBudgetLockQueryPort } from '@/modules/categories/application/ports';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

describe('UpdateBudgetUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const budgetId = '22222222-2222-4222-a222-222222222222';
  const rootCategoryId = '33333333-3333-4333-a333-333333333333';
  const childCategoryId = '44444444-4444-4444-a444-444444444444';
  const manager = {} as EntityManager;

  let useCase: UpdateBudgetUseCase;
  let budgetRepository: jest.Mocked<IBudgetRepository>;
  let categoryBudgetLockQueryPort: jest.Mocked<CategoryBudgetLockQueryPort>;

  const buildCategorySnapshot = (
    overrides: Partial<{
      id: string;
      parentId: string | null;
      isArchived: boolean;
      type: CategoryType;
      canBeManagedByUser: boolean;
    }> = {},
  ): CategoryBudgetEligibilitySnapshot => ({
    id: overrides.id ?? rootCategoryId,
    parentId: overrides.parentId !== undefined ? overrides.parentId : null,
    displayName: 'Alimentação',
    type: overrides.type ?? CategoryType.EXPENSE,
    canBeManagedByUser: overrides.canBeManagedByUser ?? true,
    isArchived: overrides.isArchived ?? false,
  });

  const buildBudget = (categoryId = rootCategoryId, limitCents = 50000): Budget =>
    Budget.reconstitute(
      {
        userId,
        categoryId,
        yearMonth: '2026-12',
        limitCents,
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
        updatedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
      budgetId,
    );

  beforeEach(async () => {
    jest.clearAllMocks();

    budgetRepository = {
      findByIdAndUserId: jest.fn(),
      findByIdAndUserIdForUpdate: jest.fn(),
      findByUserCategoryAndMonth: jest.fn(),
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
        UpdateBudgetUseCase,
        { provide: IBudgetRepository, useValue: budgetRepository },
        { provide: CategoryBudgetLockQueryPort, useValue: categoryBudgetLockQueryPort },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();

    useCase = module.get(UpdateBudgetUseCase);
  });

  describe('execute', () => {
    it('locks categories before locking budget and updates limitCents', async () => {
      const budget = buildBudget(childCategoryId, 20000);
      const child = buildCategorySnapshot({ id: childCategoryId, parentId: rootCategoryId });
      const callOrder: string[] = [];

      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockImplementation(() => {
        callOrder.push('lock_categories');
        return Promise.resolve(child);
      });
      budgetRepository.findByIdAndUserIdForUpdate.mockImplementation(() => {
        callOrder.push('lock_budget');
        return Promise.resolve(budget);
      });
      budgetRepository.findParentLimitByChildCategoryAndMonth.mockResolvedValue(60000);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(30000);

      const updated = await useCase.execute({ userId, budgetId, limitCents: 25000 });

      expect(callOrder).toEqual(['lock_categories', 'lock_budget']);
      expect(categoryBudgetLockQueryPort.lockCategoryWithParentForBudget).toHaveBeenCalledWith(
        childCategoryId,
        userId,
        { manager },
      );
      expect(budgetRepository.sumChildrenLimitsByParentAndMonth).toHaveBeenCalledWith(
        userId,
        rootCategoryId,
        '2026-12',
        budgetId,
        { manager },
      );
      expect(updated.limitCents).toBe(25000);
      expect(budgetRepository.save).toHaveBeenCalledWith(budget, { manager });
    });

    it('rejects non-positive or unsafe limitCents with InvalidBudgetError', async () => {
      await expect(useCase.execute({ userId, budgetId, limitCents: 0 })).rejects.toThrow(InvalidBudgetError);
      await expect(useCase.execute({ userId, budgetId, limitCents: 10.5 })).rejects.toThrow(InvalidBudgetError);
    });

    it('throws BudgetNotFoundError when budget does not exist initially or disappears after lock', async () => {
      budgetRepository.findByIdAndUserId.mockResolvedValue(null);

      await expect(useCase.execute({ userId, budgetId, limitCents: 10000 })).rejects.toThrow(BudgetNotFoundError);

      const budget = buildBudget(rootCategoryId, 50000);
      const root = buildCategorySnapshot({ id: rootCategoryId, parentId: null });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(root);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(null);

      await expect(useCase.execute({ userId, budgetId, limitCents: 10000 })).rejects.toThrow(BudgetNotFoundError);
    });

    it('throws BudgetCategoryNotFoundError when linked category is not found during lock', async () => {
      const budget = buildBudget(rootCategoryId, 50000);
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(null);

      await expect(useCase.execute({ userId, budgetId, limitCents: 40000 })).rejects.toThrow(
        BudgetCategoryNotFoundError,
      );
    });

    it('throws BudgetCategoryArchivedError when linked category is archived', async () => {
      const budget = buildBudget(rootCategoryId, 50000);
      const archived = buildCategorySnapshot({ id: rootCategoryId, parentId: null, isArchived: true });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(archived);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(budget);

      await expect(useCase.execute({ userId, budgetId, limitCents: 40000 })).rejects.toThrow(
        BudgetCategoryArchivedError,
      );
    });

    it('throws BudgetCategoryIneligibleError when linked category is not EXPENSE', async () => {
      const budget = buildBudget(rootCategoryId, 50000);
      const incomeCat = buildCategorySnapshot({ id: rootCategoryId, parentId: null, type: CategoryType.INCOME });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(incomeCat);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(budget);

      await expect(useCase.execute({ userId, budgetId, limitCents: 40000 })).rejects.toThrow(
        BudgetCategoryIneligibleError,
      );
    });

    it('throws BudgetLimitBelowSubcategoriesSumError when reducing root below children sum', async () => {
      const budget = buildBudget(rootCategoryId, 80000);
      const root = buildCategorySnapshot({ id: rootCategoryId, parentId: null });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(root);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(budget);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(50000);

      await expect(useCase.execute({ userId, budgetId, limitCents: 40000 })).rejects.toThrow(
        BudgetLimitBelowSubcategoriesSumError,
      );
    });

    it('throws BudgetParentLimitExceededError when increasing child beyond parent limit', async () => {
      const budget = buildBudget(childCategoryId, 20000);
      const child = buildCategorySnapshot({ id: childCategoryId, parentId: rootCategoryId });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget.mockResolvedValue(child);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(budget);
      budgetRepository.findParentLimitByChildCategoryAndMonth.mockResolvedValue(50000);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(25000);

      await expect(useCase.execute({ userId, budgetId, limitCents: 30000 })).rejects.toThrow(
        BudgetParentLimitExceededError,
      );
    });

    it('re-locks and validates against the moved category when a concurrent merge changes budget.categoryId before budget lock', async () => {
      const targetParentId = '55555555-5555-4555-a555-555555555555';
      const targetSubcategoryId = '66666666-6666-4666-a666-666666666666';

      const initialBudget = buildBudget(rootCategoryId, 20000);
      const movedBudget = buildBudget(targetSubcategoryId, 20000);
      const initialRoot = buildCategorySnapshot({ id: rootCategoryId, parentId: null });
      const targetSubcategory = buildCategorySnapshot({ id: targetSubcategoryId, parentId: targetParentId });

      budgetRepository.findByIdAndUserId.mockResolvedValue(initialBudget);
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget
        .mockResolvedValueOnce(initialRoot)
        .mockResolvedValueOnce(targetSubcategory);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(movedBudget);
      budgetRepository.findParentLimitByChildCategoryAndMonth.mockResolvedValue(50000);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(20000);

      const updated = await useCase.execute({ userId, budgetId, limitCents: 25000 });

      expect(categoryBudgetLockQueryPort.lockCategoryWithParentForBudget).toHaveBeenNthCalledWith(
        1,
        rootCategoryId,
        userId,
        { manager },
      );
      expect(categoryBudgetLockQueryPort.lockCategoryWithParentForBudget).toHaveBeenNthCalledWith(
        2,
        targetSubcategoryId,
        userId,
        { manager },
      );
      expect(budgetRepository.findParentLimitByChildCategoryAndMonth).toHaveBeenCalledWith(
        userId,
        targetParentId,
        '2026-12',
        { manager },
      );
      expect(budgetRepository.sumChildrenLimitsByParentAndMonth).toHaveBeenCalledWith(
        userId,
        targetParentId,
        '2026-12',
        budgetId,
        { manager },
      );
      expect(updated.limitCents).toBe(25000);
      expect(updated.categoryId).toBe(targetSubcategoryId);

      // Also validates hierarchy rejection against the moved category's new parent
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget
        .mockResolvedValueOnce(initialRoot)
        .mockResolvedValueOnce(targetSubcategory);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(30000);

      await expect(useCase.execute({ userId, budgetId, limitCents: 25000 })).rejects.toThrow(
        BudgetParentLimitExceededError,
      );

      // Throws BudgetCategoryNotFoundError if moved category disappears before re-lock
      categoryBudgetLockQueryPort.lockCategoryWithParentForBudget
        .mockResolvedValueOnce(initialRoot)
        .mockResolvedValueOnce(null);

      await expect(useCase.execute({ userId, budgetId, limitCents: 25000 })).rejects.toThrow(
        BudgetCategoryNotFoundError,
      );
    });
  });
});
