/* eslint-disable @typescript-eslint/unbound-method */
import { BudgetCategoryLifecyclePort } from '@/modules/budgets/application/ports';
import { CategoryType } from '@/common/models/enums';
import {
  CategoryHasSubcategoriesError,
  CategoryInvalidMergeError,
  CategoryMergeBudgetConflictError,
  CategoryMergeBudgetLimitExceededError,
  CategoryNotFoundError,
} from '@/modules/categories/application/errors';
import { DeleteCategoryWithMergeUseCase } from '@/modules/categories/application/use-cases/delete-category-with-merge/delete-category-with-merge.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

describe('DeleteCategoryWithMergeUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const sourceId = '22222222-2222-4222-a222-222222222222';
  const targetId = '33333333-3333-4333-a333-333333333333';
  const targetParentId = '44444444-4444-4444-a444-444444444444';
  const manager = {} as EntityManager;

  let useCase: DeleteCategoryWithMergeUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;
  let budgetCategoryLifecyclePort: jest.Mocked<BudgetCategoryLifecyclePort>;

  const buildCategory = (overrides: {
    id: string;
    parentId?: string | null;
    type?: CategoryType;
    isSystem?: boolean;
    isArchived?: boolean;
  }) => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId: overrides.parentId !== undefined ? overrides.parentId : null,
        name: 'cat',
        displayName: 'Cat',
        description: null,
        type: overrides.type ?? CategoryType.EXPENSE,
        colorToken: null,
        iconKey: null,
        isSystem: overrides.isSystem ?? false,
        includeInReports: true,
        isArchived: overrides.isArchived ?? false,
        archivedAt: overrides.isArchived ? now : null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      overrides.id,
    );
  };

  beforeEach(async () => {
    jest.clearAllMocks();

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
      hasAnyChildren: jest.fn().mockResolvedValue(false),
      findActiveByNameAndScope: jest.fn(),
      findActiveSystemByType: jest.fn(),
      existsActiveByNameAndScope: jest.fn(),
      hasTransactions: jest.fn(),
      moveTransactionsToCategory: jest.fn().mockResolvedValue(undefined),
      save: jest.fn(),
      delete: jest.fn().mockResolvedValue(undefined),
      invalidateUserCache: jest.fn().mockResolvedValue(undefined),
    };

    const dataSource = {
      transaction: jest.fn(
        async <T>(callback: (txManager: EntityManager) => Promise<T>): Promise<T> => callback(manager),
      ),
    } as unknown as DataSource;

    budgetCategoryLifecyclePort = {
      countByCategoryId: jest.fn(),
      findTargetParentIdForLock: jest.fn().mockResolvedValue(null),
      validateAndMoveBudgetsForMerge: jest.fn().mockResolvedValue({ ok: true, movedCount: 0 }),
      validateMoveParentForBudgets: jest.fn(),
    } as unknown as jest.Mocked<BudgetCategoryLifecyclePort>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeleteCategoryWithMergeUseCase,
        { provide: ICategoryRepository, useValue: categoryRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: BudgetCategoryLifecyclePort, useValue: budgetCategoryLifecyclePort },
      ],
    }).compile();

    useCase = module.get(DeleteCategoryWithMergeUseCase);
  });

  describe('execute', () => {
    it('allows merging a subcategory into its own active parent category and invalidates cache', async () => {
      const subcategory = buildCategory({ id: sourceId, parentId: targetId });
      const parent = buildCategory({ id: targetId, parentId: null });
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([subcategory, parent]);

      await useCase.execute({ userId, categoryId: sourceId, targetCategoryId: targetId });

      expect(budgetCategoryLifecyclePort.findTargetParentIdForLock).toHaveBeenCalledWith(targetId, userId, { manager });
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith([sourceId, targetId], userId, {
        manager,
      });
      expect(budgetCategoryLifecyclePort.validateAndMoveBudgetsForMerge).toHaveBeenCalledWith(
        {
          userId,
          sourceCategoryId: sourceId,
          targetCategoryId: targetId,
          targetParentId: null,
        },
        { manager },
      );
      expect(categoryRepository.moveTransactionsToCategory).toHaveBeenCalledWith(sourceId, targetId, userId, {
        manager,
      });
      expect(categoryRepository.delete).toHaveBeenCalledWith(sourceId, userId, { manager });
      expect(categoryRepository.invalidateUserCache).toHaveBeenCalledWith(userId, [sourceId]);
    });

    it('locks targetParentId together with source and target and moves budgets when target is a subcategory', async () => {
      const source = buildCategory({ id: sourceId, parentId: null });
      const target = buildCategory({ id: targetId, parentId: targetParentId });
      budgetCategoryLifecyclePort.findTargetParentIdForLock.mockResolvedValue(targetParentId);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([source, target]);
      budgetCategoryLifecyclePort.validateAndMoveBudgetsForMerge.mockResolvedValue({ ok: true, movedCount: 2 });

      await useCase.execute({ userId, categoryId: sourceId, targetCategoryId: targetId });

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith(
        [sourceId, targetId, targetParentId],
        userId,
        { manager },
      );
      expect(categoryRepository.findByIdAndUserIdForUpdate).not.toHaveBeenCalled();
      expect(budgetCategoryLifecyclePort.validateAndMoveBudgetsForMerge).toHaveBeenCalledWith(
        {
          userId,
          sourceCategoryId: sourceId,
          targetCategoryId: targetId,
          targetParentId,
        },
        { manager },
      );
      expect(categoryRepository.moveTransactionsToCategory).toHaveBeenCalledWith(sourceId, targetId, userId, {
        manager,
      });
      expect(categoryRepository.delete).toHaveBeenCalledWith(sourceId, userId, { manager });
    });

    it('locks updated target.parentId if parentId changed concurrently before lock acquisition', async () => {
      const concurrentNewParentId = '55555555-5555-4555-a555-555555555555';
      const source = buildCategory({ id: sourceId, parentId: null });
      const target = buildCategory({ id: targetId, parentId: concurrentNewParentId });
      budgetCategoryLifecyclePort.findTargetParentIdForLock.mockResolvedValue(targetParentId);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([source, target]);

      await useCase.execute({ userId, categoryId: sourceId, targetCategoryId: targetId });

      expect(categoryRepository.findByIdAndUserIdForUpdate).toHaveBeenCalledWith(concurrentNewParentId, userId, {
        manager,
      });
    });

    it('blocks merge with CategoryMergeBudgetConflictError on Caso C (SAME_MONTH_CONFLICT)', async () => {
      const source = buildCategory({ id: sourceId, parentId: null });
      const target = buildCategory({ id: targetId, parentId: null });
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([source, target]);
      budgetCategoryLifecyclePort.validateAndMoveBudgetsForMerge.mockResolvedValue({
        ok: false,
        reason: 'SAME_MONTH_CONFLICT',
        conflictingYearMonths: ['2026-11', '2026-12'],
      });

      const error = await useCase
        .execute({ userId, categoryId: sourceId, targetCategoryId: targetId })
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(CategoryMergeBudgetConflictError);
      expect((error as CategoryMergeBudgetConflictError).details).toEqual({
        conflictingYearMonths: ['2026-11', '2026-12'],
      });
      expect(categoryRepository.moveTransactionsToCategory).not.toHaveBeenCalled();
      expect(categoryRepository.delete).not.toHaveBeenCalled();
    });

    it('blocks merge with CategoryMergeBudgetLimitExceededError on Caso A/B (HIERARCHY_LIMIT_EXCEEDED)', async () => {
      const source = buildCategory({ id: sourceId, parentId: null });
      const target = buildCategory({ id: targetId, parentId: targetParentId });
      const conflicts = [
        {
          yearMonth: '2026-12',
          parentCategoryId: targetParentId,
          parentLimitCents: 50000,
          projectedChildrenSumCents: 65000,
        },
      ];
      budgetCategoryLifecyclePort.findTargetParentIdForLock.mockResolvedValue(targetParentId);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([source, target]);
      budgetCategoryLifecyclePort.validateAndMoveBudgetsForMerge.mockResolvedValue({
        ok: false,
        reason: 'HIERARCHY_LIMIT_EXCEEDED',
        conflicts,
      });

      const error = await useCase
        .execute({ userId, categoryId: sourceId, targetCategoryId: targetId })
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(CategoryMergeBudgetLimitExceededError);
      expect((error as CategoryMergeBudgetLimitExceededError).details).toEqual({ conflicts });
      expect(categoryRepository.moveTransactionsToCategory).not.toHaveBeenCalled();
      expect(categoryRepository.delete).not.toHaveBeenCalled();
    });

    it('blocks merging a root category that has any children (active or archived)', async () => {
      const root = buildCategory({ id: sourceId, parentId: null });
      const target = buildCategory({ id: targetId, parentId: null });
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([root, target]);
      categoryRepository.hasAnyChildren.mockResolvedValue(true);

      await expect(useCase.execute({ userId, categoryId: sourceId, targetCategoryId: targetId })).rejects.toThrow(
        CategoryHasSubcategoriesError,
      );
      expect(categoryRepository.moveTransactionsToCategory).not.toHaveBeenCalled();
    });

    it('rejects self-merge, missing source, archived target, and type mismatch', async () => {
      await expect(useCase.execute({ userId, categoryId: sourceId, targetCategoryId: sourceId })).rejects.toThrow(
        CategoryInvalidMergeError,
      );

      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValueOnce([]);
      await expect(useCase.execute({ userId, categoryId: sourceId, targetCategoryId: targetId })).rejects.toThrow(
        CategoryNotFoundError,
      );

      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValueOnce([
        buildCategory({ id: sourceId, parentId: null }),
        buildCategory({ id: targetId, isArchived: true }),
      ]);
      await expect(useCase.execute({ userId, categoryId: sourceId, targetCategoryId: targetId })).rejects.toThrow(
        CategoryInvalidMergeError,
      );

      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValueOnce([
        buildCategory({ id: sourceId, type: CategoryType.EXPENSE }),
        buildCategory({ id: targetId, type: CategoryType.INCOME }),
      ]);
      await expect(useCase.execute({ userId, categoryId: sourceId, targetCategoryId: targetId })).rejects.toThrow(
        CategoryInvalidMergeError,
      );
    });
  });
});
