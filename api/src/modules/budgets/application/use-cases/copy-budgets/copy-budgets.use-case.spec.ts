/* eslint-disable @typescript-eslint/unbound-method */
import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { CategoryType } from '@/common/models/enums';
import { BudgetCopySameMonthError } from '@/modules/budgets/application/errors';
import { CopyBudgetsUseCase } from '@/modules/budgets/application/use-cases/copy-budgets/copy-budgets.use-case';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { BudgetCopySkipReason } from '@/modules/budgets/domain/enums';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

describe('CopyBudgetsUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const rootId = '22222222-2222-4222-a222-222222222222';
  const child1Id = '33333333-3333-4333-a333-333333333333';
  const child2Id = '44444444-4444-4444-a444-444444444444';
  const archivedId = '55555555-5555-4555-a555-555555555555';
  const existingRootId = '66666666-6666-4666-a666-666666666666';
  const conflictRootId = '77777777-7777-4777-a777-777777777777';
  const conflictChildId = '88888888-8888-4888-a888-888888888888';
  const manager = {} as EntityManager;

  let useCase: CopyBudgetsUseCase;
  let budgetRepository: jest.Mocked<IBudgetRepository>;
  let categoryRepository: jest.Mocked<ICategoryRepository>;

  const buildCategory = (
    id: string,
    displayName: string,
    parentId: string | null = null,
    isArchived = false,
  ): Category => {
    const now = new Date('2026-12-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId,
        name: displayName.toLowerCase(),
        displayName,
        description: null,
        type: CategoryType.EXPENSE,
        colorToken: null,
        iconKey: null,
        isSystem: false,
        includeInReports: true,
        isArchived,
        archivedAt: isArchived ? now : null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      id,
    );
  };

  const buildBudget = (id: string, categoryId: string, yearMonth: string, limitCents: number): Budget =>
    Budget.reconstitute(
      {
        userId,
        categoryId,
        yearMonth,
        limitCents,
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
        updatedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
      id,
    );

  beforeEach(async () => {
    jest.clearAllMocks();

    budgetRepository = {
      findByIdAndUserId: jest.fn(),
      findByIdAndUserIdForUpdate: jest.fn(),
      findByUserCategoryAndMonth: jest.fn(),
      listByUserAndMonth: jest.fn(),
      sumChildrenLimitsByParentAndMonth: jest.fn(),
      findParentLimitByChildCategoryAndMonth: jest.fn(),
      save: jest.fn(),
      saveMany: jest.fn((budgets: Budget[]) => Promise.resolve(budgets)),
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
        CopyBudgetsUseCase,
        { provide: IBudgetRepository, useValue: budgetRepository },
        { provide: ICategoryRepository, useValue: categoryRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();

    useCase = module.get(CopyBudgetsUseCase);
  });

  describe('execute', () => {
    it('rejects invalid yearMonth formats and same source/target month', async () => {
      await expect(useCase.execute({ userId, sourceYearMonth: '0000-01', targetYearMonth: '2026-12' })).rejects.toThrow(
        InvalidBudgetError,
      );

      await expect(useCase.execute({ userId, sourceYearMonth: '2026-12', targetYearMonth: '2026-12' })).rejects.toThrow(
        BudgetCopySameMonthError,
      );
    });

    it('returns empty zeroed result when source month has no budgets', async () => {
      budgetRepository.listByUserAndMonth.mockResolvedValue([]);

      const result = await useCase.execute({
        userId,
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
      });

      expect(result).toEqual({
        object: RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT,
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
        copiedCount: 0,
        skippedCount: 0,
        skippedExistingCount: 0,
        skippedArchivedCount: 0,
        skippedConflictCount: 0,
        copied: [],
        skipped: [],
      });
      expect(budgetRepository.saveMany).not.toHaveBeenCalled();
    });

    it('copies roots before children and skips archived, existing, and hierarchy conflicts with detailed report', async () => {
      const rootCat = buildCategory(rootId, 'Alimentação', null);
      const child1Cat = buildCategory(child1Id, 'Mercado', rootId);
      const child2Cat = buildCategory(child2Id, 'Delivery', rootId);
      const archivedCat = buildCategory(archivedId, 'Antiga', null, true);
      const existingRootCat = buildCategory(existingRootId, 'Moradia', null);
      const conflictRootCat = buildCategory(conflictRootId, 'Transporte', null);
      const conflictChildCat = buildCategory(conflictChildId, 'Uber', conflictRootId);

      const allCategories = [
        rootCat,
        child1Cat,
        child2Cat,
        archivedCat,
        existingRootCat,
        conflictRootCat,
        conflictChildCat,
      ];

      // Note: source budgets provided with child BEFORE root to prove sorting puts roots first
      const sourceBudgets = [
        buildBudget('b-child1', child1Id, '2026-12', 30000),
        buildBudget('b-child2', child2Id, '2026-12', 25000), // exceeds remaining 20000 under root(50000)!
        buildBudget('b-root', rootId, '2026-12', 50000),
        buildBudget('b-archived', archivedId, '2026-12', 10000),
        buildBudget('b-existing', existingRootId, '2026-12', 90000),
        buildBudget('b-conflict-root', conflictRootId, '2026-12', 20000), // target already has child=30000 -> LIMIT_BELOW_SUBCATEGORIES_SUM
      ];

      const targetBudgets = [
        buildBudget('t-existing', existingRootId, '2027-01', 95000),
        buildBudget('t-conflict-child', conflictChildId, '2027-01', 30000),
      ];

      budgetRepository.listByUserAndMonth.mockImplementation((_userId, yearMonth) => {
        return Promise.resolve(yearMonth === '2026-12' ? sourceBudgets : targetBudgets);
      });
      categoryRepository.listByUserId.mockResolvedValue(allCategories);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue(allCategories);

      const result = await useCase.execute({
        userId,
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
      });

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith(
        expect.arrayContaining([
          rootId,
          child1Id,
          child2Id,
          archivedId,
          existingRootId,
          conflictRootId,
          conflictChildId,
        ]),
        userId,
        { manager },
      );

      // saveMany called twice: roots first ([root]), then children ([child1])
      expect(budgetRepository.saveMany).toHaveBeenCalledTimes(2);
      const firstBatch = budgetRepository.saveMany.mock.calls[0][0];
      const secondBatch = budgetRepository.saveMany.mock.calls[1][0];
      expect(firstBatch.map(b => b.categoryId)).toEqual([rootId]);
      expect(secondBatch.map(b => b.categoryId)).toEqual([child1Id]);

      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT);
      expect(result.copiedCount).toBe(2);
      expect(result.skippedCount).toBe(4);
      expect(result.skippedArchivedCount).toBe(1);
      expect(result.skippedExistingCount).toBe(1);
      expect(result.skippedConflictCount).toBe(2);

      expect(result.copied.map(item => item.categoryId)).toEqual([rootId, child1Id]);
      expect(result.skipped).toEqual([
        expect.objectContaining({
          categoryId: archivedId,
          reason: BudgetCopySkipReason.ARCHIVED_CATEGORY,
        }),
        expect.objectContaining({
          categoryId: existingRootId,
          reason: BudgetCopySkipReason.ALREADY_EXISTS,
        }),
        expect.objectContaining({
          categoryId: conflictRootId,
          reason: BudgetCopySkipReason.LIMIT_BELOW_SUBCATEGORIES_SUM,
        }),
        expect.objectContaining({
          categoryId: child2Id,
          reason: BudgetCopySkipReason.PARENT_LIMIT_EXCEEDED,
        }),
      ]);
    });

    it('accumulates and compares target children limits in BigInt without precision loss near Number.MAX_SAFE_INTEGER', async () => {
      const rootCat = buildCategory(rootId, 'Alimentação', null);
      const child1Cat = buildCategory(child1Id, 'Mercado', rootId);
      const child2Cat = buildCategory(child2Id, 'Delivery', rootId);
      const allCategories = [rootCat, child1Cat, child2Cat];

      // Target already has two children summing Number.MAX_SAFE_INTEGER + 2 (9007199254740993n),
      // which in IEEE-754 number would round down to 9007199254740992 if summed as float.
      const sourceBudgets = [buildBudget('b-root', rootId, '2026-12', Number.MAX_SAFE_INTEGER)];
      const targetBudgets = [
        buildBudget('t-child1', child1Id, '2027-01', Number.MAX_SAFE_INTEGER),
        buildBudget('t-child2', child2Id, '2027-01', 2),
      ];

      budgetRepository.listByUserAndMonth.mockImplementation((_userId, yearMonth) => {
        return Promise.resolve(yearMonth === '2026-12' ? sourceBudgets : targetBudgets);
      });
      categoryRepository.listByUserId.mockResolvedValue(allCategories);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue(allCategories);

      const result = await useCase.execute({
        userId,
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
      });

      expect(result.copiedCount).toBe(0);
      expect(result.skippedConflictCount).toBe(1);
      expect(result.skipped).toEqual([
        expect.objectContaining({
          categoryId: rootId,
          reason: BudgetCopySkipReason.LIMIT_BELOW_SUBCATEGORIES_SUM,
        }),
      ]);
    });
  });
});
