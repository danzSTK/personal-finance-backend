/* eslint-disable @typescript-eslint/unbound-method */
import { BudgetCategoryLifecyclePort } from '@/modules/budgets/application/ports';
import { CategoryType } from '@/common/models/enums';
import {
  CategoryHasBudgetsError,
  CategoryHasSubcategoriesError,
  CategoryHasTransactionsError,
  CategoryNotFoundError,
  CategoryNotManageableApplicationError,
} from '@/modules/categories/application/errors';
import { DeleteCategoryUseCase } from '@/modules/categories/application/use-cases/delete-category/delete-category.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

describe('DeleteCategoryUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const categoryId = '22222222-2222-4222-a222-222222222222';
  const parentId = '33333333-3333-4333-a333-333333333333';
  const manager = {} as EntityManager;

  let useCase: DeleteCategoryUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;
  let budgetCategoryLifecyclePort: jest.Mocked<BudgetCategoryLifecyclePort>;

  const buildCategory = (overrides: { parentId?: string | null; isSystem?: boolean } = {}) => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId: overrides.parentId !== undefined ? overrides.parentId : null,
        name: 'alimentacao',
        displayName: 'Alimentação',
        description: null,
        type: CategoryType.EXPENSE,
        colorToken: null,
        iconKey: null,
        isSystem: overrides.isSystem ?? false,
        includeInReports: true,
        isArchived: false,
        archivedAt: null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      categoryId,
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
      hasTransactions: jest.fn().mockResolvedValue(false),
      moveTransactionsToCategory: jest.fn(),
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
      countByCategoryId: jest.fn().mockResolvedValue(0),
      findTargetParentIdForLock: jest.fn(),
      validateAndMoveBudgetsForMerge: jest.fn(),
      validateMoveParentForBudgets: jest.fn(),
    } as unknown as jest.Mocked<BudgetCategoryLifecyclePort>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeleteCategoryUseCase,
        { provide: ICategoryRepository, useValue: categoryRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: BudgetCategoryLifecyclePort, useValue: budgetCategoryLifecyclePort },
      ],
    }).compile();

    useCase = module.get(DeleteCategoryUseCase);
  });

  describe('execute', () => {
    it('deletes a root category with no children and no transactions, then invalidates cache with categoryId', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(buildCategory({ parentId: null }));

      await useCase.execute({ userId, categoryId });

      expect(categoryRepository.hasAnyChildren).toHaveBeenCalledWith(categoryId, userId, { manager });
      expect(categoryRepository.hasTransactions).toHaveBeenCalledWith(categoryId, userId, { manager });
      expect(budgetCategoryLifecyclePort.countByCategoryId).toHaveBeenCalledWith(categoryId, userId, { manager });
      expect(categoryRepository.delete).toHaveBeenCalledWith(categoryId, userId, { manager });
      expect(categoryRepository.invalidateUserCache).toHaveBeenCalledWith(userId, [categoryId]);
    });

    it('deletes a subcategory without calling hasAnyChildren', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(buildCategory({ parentId }));

      await useCase.execute({ userId, categoryId });

      expect(categoryRepository.hasAnyChildren).not.toHaveBeenCalled();
      expect(categoryRepository.delete).toHaveBeenCalledWith(categoryId, userId, { manager });
    });

    it('blocks deleting a root category that has any children (active or archived)', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(buildCategory({ parentId: null }));
      categoryRepository.hasAnyChildren.mockResolvedValue(true);

      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryHasSubcategoriesError);
      expect(categoryRepository.delete).not.toHaveBeenCalled();
    });

    it('blocks deleting a category that has transactions', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(buildCategory({ parentId }));
      categoryRepository.hasTransactions.mockResolvedValue(true);

      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryHasTransactionsError);
      expect(budgetCategoryLifecyclePort.countByCategoryId).not.toHaveBeenCalled();
    });

    it('blocks deleting a category that has linked budgets with CategoryHasBudgetsError and count details', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(buildCategory({ parentId }));
      budgetCategoryLifecyclePort.countByCategoryId.mockResolvedValue(2);

      const error = await useCase.execute({ userId, categoryId }).catch((err: unknown) => err);

      expect(error).toBeInstanceOf(CategoryHasBudgetsError);
      expect((error as CategoryHasBudgetsError).details).toEqual({ budgetsCount: 2 });
      expect(categoryRepository.delete).not.toHaveBeenCalled();
      expect(categoryRepository.invalidateUserCache).not.toHaveBeenCalled();
    });

    it('throws CategoryNotFoundError and CategoryNotManageableApplicationError appropriately', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValueOnce(null);
      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryNotFoundError);

      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValueOnce(buildCategory({ isSystem: true }));
      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryNotManageableApplicationError);
    });
  });
});
