/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType } from '@/common/models/enums';
import {
  BudgetCategoryArchivedError,
  BudgetCategoryIneligibleError,
  BudgetLimitBelowSubcategoriesSumError,
  BudgetNotFoundError,
  BudgetParentLimitExceededError,
} from '@/modules/budgets/application/errors';
import { UpdateBudgetUseCase } from '@/modules/budgets/application/use-cases/update-budget/update-budget.use-case';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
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
  let categoryRepository: jest.Mocked<ICategoryRepository>;

  const buildCategory = (
    overrides: Partial<{ id: string; parentId: string | null; isArchived: boolean; type: CategoryType }> = {},
  ): Category => {
    const now = new Date('2026-12-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId: overrides.parentId !== undefined ? overrides.parentId : null,
        name: 'alimentacao',
        displayName: 'Alimentação',
        description: null,
        type: overrides.type ?? CategoryType.EXPENSE,
        colorToken: null,
        iconKey: null,
        isSystem: false,
        includeInReports: true,
        isArchived: overrides.isArchived ?? false,
        archivedAt: overrides.isArchived ? now : null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      overrides.id ?? rootCategoryId,
    );
  };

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

    categoryRepository = {
      findByIdAndUserId: jest.fn(),
      findByIdAndUserIdForUpdate: jest.fn(),
      findByIdsAndUserIdForUpdate: jest.fn(),
      listByUserId: jest.fn(),
      listByUserIdAndType: jest.fn(),
      listManagementCategories: jest.fn(),
      listChildrenByParentId: jest.fn(),
      findSubcategoryIdsByParentId: jest.fn(),
      hasActiveChildren: jest.fn(),
      hasAnyChildren: jest.fn(),
      findActiveByNameAndScope: jest.fn(),
      findActiveSystemByType: jest.fn(),
      existsActiveByNameAndScope: jest.fn(),
      hasTransactions: jest.fn(),
      moveTransactionsToCategory: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
      invalidateUserCache: jest.fn(),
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
        { provide: ICategoryRepository, useValue: categoryRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();

    useCase = module.get(UpdateBudgetUseCase);
  });

  describe('execute', () => {
    it('locks categories before locking budget and updates limitCents', async () => {
      const budget = buildBudget(childCategoryId, 20000);
      const child = buildCategory({ id: childCategoryId, parentId: rootCategoryId });
      const callOrder: string[] = [];

      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryRepository.findByIdAndUserId.mockResolvedValue(child);
      categoryRepository.findByIdsAndUserIdForUpdate.mockImplementation(() => {
        callOrder.push('lock_categories');
        return Promise.resolve([child]);
      });
      budgetRepository.findByIdAndUserIdForUpdate.mockImplementation(() => {
        callOrder.push('lock_budget');
        return Promise.resolve(budget);
      });
      budgetRepository.findParentLimitByChildCategoryAndMonth.mockResolvedValue(60000);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(30000);

      const updated = await useCase.execute({ userId, budgetId, limitCents: 25000 });

      expect(callOrder).toEqual(['lock_categories', 'lock_budget']);
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith(
        [childCategoryId, rootCategoryId],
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
      const root = buildCategory({ id: rootCategoryId, parentId: null });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryRepository.findByIdAndUserId.mockResolvedValue(root);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([root]);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(null);

      await expect(useCase.execute({ userId, budgetId, limitCents: 10000 })).rejects.toThrow(BudgetNotFoundError);
    });

    it('throws BudgetCategoryArchivedError when linked category is archived', async () => {
      const budget = buildBudget(rootCategoryId, 50000);
      const archived = buildCategory({ id: rootCategoryId, parentId: null, isArchived: true });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryRepository.findByIdAndUserId.mockResolvedValue(archived);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([archived]);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(budget);

      await expect(useCase.execute({ userId, budgetId, limitCents: 40000 })).rejects.toThrow(
        BudgetCategoryArchivedError,
      );
    });

    it('throws BudgetCategoryIneligibleError when linked category is not EXPENSE', async () => {
      const budget = buildBudget(rootCategoryId, 50000);
      const incomeCat = buildCategory({ id: rootCategoryId, parentId: null, type: CategoryType.INCOME });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryRepository.findByIdAndUserId.mockResolvedValue(incomeCat);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([incomeCat]);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(budget);

      await expect(useCase.execute({ userId, budgetId, limitCents: 40000 })).rejects.toThrow(
        BudgetCategoryIneligibleError,
      );
    });

    it('throws BudgetLimitBelowSubcategoriesSumError when reducing root below children sum', async () => {
      const budget = buildBudget(rootCategoryId, 80000);
      const root = buildCategory({ id: rootCategoryId, parentId: null });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryRepository.findByIdAndUserId.mockResolvedValue(root);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([root]);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(budget);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(50000);

      await expect(useCase.execute({ userId, budgetId, limitCents: 40000 })).rejects.toThrow(
        BudgetLimitBelowSubcategoriesSumError,
      );
    });

    it('throws BudgetParentLimitExceededError when increasing child beyond parent limit', async () => {
      const budget = buildBudget(childCategoryId, 20000);
      const child = buildCategory({ id: childCategoryId, parentId: rootCategoryId });
      budgetRepository.findByIdAndUserId.mockResolvedValue(budget);
      categoryRepository.findByIdAndUserId.mockResolvedValue(child);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([child]);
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
      const initialRoot = buildCategory({ id: rootCategoryId, parentId: null });
      const targetSubcategory = buildCategory({ id: targetSubcategoryId, parentId: targetParentId });

      budgetRepository.findByIdAndUserId.mockResolvedValue(initialBudget);
      categoryRepository.findByIdAndUserId.mockResolvedValueOnce(initialRoot).mockResolvedValueOnce(targetSubcategory);
      categoryRepository.findByIdsAndUserIdForUpdate
        .mockResolvedValueOnce([initialRoot])
        .mockResolvedValueOnce([targetSubcategory]);
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(movedBudget);
      budgetRepository.findParentLimitByChildCategoryAndMonth.mockResolvedValue(50000);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(20000);

      const updated = await useCase.execute({ userId, budgetId, limitCents: 25000 });

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenNthCalledWith(1, [rootCategoryId], userId, {
        manager,
      });
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenNthCalledWith(
        2,
        [targetSubcategoryId, targetParentId],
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
      categoryRepository.findByIdAndUserId.mockResolvedValueOnce(initialRoot).mockResolvedValueOnce(targetSubcategory);
      categoryRepository.findByIdsAndUserIdForUpdate
        .mockResolvedValueOnce([initialRoot])
        .mockResolvedValueOnce([targetSubcategory]);
      budgetRepository.sumChildrenLimitsByParentAndMonth.mockResolvedValue(30000);

      await expect(useCase.execute({ userId, budgetId, limitCents: 25000 })).rejects.toThrow(
        BudgetParentLimitExceededError,
      );
    });
  });
});
