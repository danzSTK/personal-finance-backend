/* eslint-disable @typescript-eslint/unbound-method */
import { BudgetCategoryLifecyclePort } from '@/modules/budgets/application/ports';
import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import {
  CategoryHierarchyDepthExceededError,
  CategoryMoveBudgetLimitExceededError,
  CategoryNameAlreadyExistsError,
  CategoryNotFoundError,
  CategoryNotManageableApplicationError,
  CategoryParentArchivedError,
  CategoryParentNotFoundError,
  CategoryParentTypeMismatchError,
  CategoryUpdateEmptyError,
} from '@/modules/categories/application/errors';
import { UpdateCategoryUseCase } from '@/modules/categories/application/use-cases/update-category/update-category.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { InvalidCategoryError } from '@/modules/categories/domain/errors';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

describe('UpdateCategoryUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const categoryId = '22222222-2222-4222-a222-222222222222';
  const oldParentId = '33333333-3333-4333-a333-333333333333';
  const newParentId = '44444444-4444-4444-a444-444444444444';
  const manager = {} as EntityManager;

  let useCase: UpdateCategoryUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;
  let dataSource: DataSource;
  let budgetCategoryLifecyclePort: jest.Mocked<BudgetCategoryLifecyclePort>;

  const buildCategory = (
    overrides: {
      id?: string;
      parentId?: string | null;
      name?: string;
      displayName?: string;
      type?: CategoryType;
      isSystem?: boolean;
      isArchived?: boolean;
    } = {},
  ) => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId: overrides.parentId !== undefined ? overrides.parentId : null,
        name: overrides.name ?? 'delivery',
        displayName: overrides.displayName ?? 'Delivery',
        description: null,
        type: overrides.type ?? CategoryType.EXPENSE,
        colorToken: ColorToken.EMERALD,
        iconKey: IconKey.UTENSILS,
        isSystem: overrides.isSystem ?? false,
        includeInReports: true,
        isArchived: overrides.isArchived ?? false,
        archivedAt: overrides.isArchived ? now : null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      overrides.id ?? categoryId,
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
      existsActiveByNameAndScope: jest.fn().mockResolvedValue(false),
      hasTransactions: jest.fn(),
      moveTransactionsToCategory: jest.fn(),
      save: jest.fn((category: Category) => Promise.resolve(category)),
      delete: jest.fn(),
      invalidateUserCache: jest.fn().mockResolvedValue(undefined),
    };

    const transaction = jest.fn(
      async <T>(callback: (transactionManager: EntityManager) => Promise<T>): Promise<T> => callback(manager),
    );
    dataSource = { transaction } as unknown as DataSource;

    budgetCategoryLifecyclePort = {
      countByCategoryId: jest.fn(),
      findTargetParentIdForLock: jest.fn(),
      validateAndMoveBudgetsForMerge: jest.fn(),
      validateMoveParentForBudgets: jest.fn().mockResolvedValue({ ok: true }),
    } as unknown as jest.Mocked<BudgetCategoryLifecyclePort>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UpdateCategoryUseCase,
        { provide: ICategoryRepository, useValue: categoryRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: BudgetCategoryLifecyclePort, useValue: budgetCategoryLifecyclePort },
      ],
    }).compile();

    useCase = module.get(UpdateCategoryUseCase);
  });

  describe('execute', () => {
    it('promotes a subcategory to root when patch.parentId is null', async () => {
      const subcategory = buildCategory({ parentId: oldParentId });
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(subcategory);

      const result = await useCase.execute({
        userId,
        categoryId,
        patch: { parentId: null },
      });

      expect(result.parentId).toBeNull();
      expect(budgetCategoryLifecyclePort.validateMoveParentForBudgets).not.toHaveBeenCalled();
      expect(categoryRepository.existsActiveByNameAndScope).toHaveBeenCalledWith(
        userId,
        CategoryType.EXPENSE,
        null,
        'delivery',
        categoryId,
        { manager },
      );
      expect(categoryRepository.invalidateUserCache).toHaveBeenCalledWith(userId);
    });

    it('moves a subcategory to another compatible root parent using ordered pair lock', async () => {
      const subcategory = buildCategory({ parentId: oldParentId });
      const newParent = buildCategory({ id: newParentId, parentId: null, name: 'lazer', displayName: 'Lazer' });
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([subcategory, newParent]);

      const result = await useCase.execute({
        userId,
        categoryId,
        patch: { parentId: newParentId },
      });

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith([categoryId, newParentId], userId, {
        manager,
      });
      expect(budgetCategoryLifecyclePort.validateMoveParentForBudgets).toHaveBeenCalledWith(
        {
          userId,
          categoryId,
          newParentId,
        },
        { manager },
      );
      expect(result.parentId).toBe(newParentId);
      expect(categoryRepository.existsActiveByNameAndScope).toHaveBeenCalledWith(
        userId,
        CategoryType.EXPENSE,
        newParentId,
        'delivery',
        categoryId,
        { manager },
      );
    });

    it('demotes a root category without children to a subcategory', async () => {
      const root = buildCategory({ parentId: null });
      const newParent = buildCategory({ id: newParentId, parentId: null, name: 'lazer', displayName: 'Lazer' });
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([root, newParent]);
      categoryRepository.hasAnyChildren.mockResolvedValue(false);

      const result = await useCase.execute({
        userId,
        categoryId,
        patch: { parentId: newParentId },
      });

      expect(categoryRepository.hasAnyChildren).toHaveBeenCalledWith(categoryId, userId, { manager });
      expect(result.parentId).toBe(newParentId);
    });

    it('blocks demoting a root category that already has children (active or archived)', async () => {
      const root = buildCategory({ parentId: null });
      const newParent = buildCategory({ id: newParentId, parentId: null });
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([root, newParent]);
      categoryRepository.hasAnyChildren.mockResolvedValue(true);

      await expect(useCase.execute({ userId, categoryId, patch: { parentId: newParentId } })).rejects.toThrow(
        CategoryHierarchyDepthExceededError,
      );
    });

    it('does not trigger uniqueness or parent error when patch.parentId equals current parentId', async () => {
      const subcategory = buildCategory({ parentId: newParentId });
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([subcategory]);

      const result = await useCase.execute({
        userId,
        categoryId,
        patch: { parentId: newParentId },
      });

      expect(result.parentId).toBe(newParentId);
      expect(categoryRepository.existsActiveByNameAndScope).not.toHaveBeenCalled();
    });

    it('throws InvalidCategoryError on self-parent', async () => {
      const category = buildCategory();
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(category);

      await expect(useCase.execute({ userId, categoryId, patch: { parentId: categoryId } })).rejects.toThrow(
        InvalidCategoryError,
      );
    });

    it('throws CategoryUpdateEmptyError when patch has no defined fields', async () => {
      const category = buildCategory();
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(category);

      await expect(useCase.execute({ userId, categoryId, patch: {} })).rejects.toThrow(CategoryUpdateEmptyError);
    });

    it('throws CategoryNotFoundError and CategoryNotManageableApplicationError for missing/uneditable category', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValueOnce(null);
      await expect(useCase.execute({ userId, categoryId, patch: { displayName: 'Novo' } })).rejects.toThrow(
        CategoryNotFoundError,
      );

      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValueOnce(buildCategory({ isArchived: true }));
      await expect(useCase.execute({ userId, categoryId, patch: { displayName: 'Novo' } })).rejects.toThrow(
        CategoryNotManageableApplicationError,
      );
    });

    it('validates target parent existence, archive state, depth, type, and scope uniqueness', async () => {
      const subcategory = buildCategory({ parentId: oldParentId, type: CategoryType.EXPENSE });

      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValueOnce([subcategory]);
      await expect(useCase.execute({ userId, categoryId, patch: { parentId: newParentId } })).rejects.toThrow(
        CategoryParentNotFoundError,
      );

      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValueOnce([
        subcategory,
        buildCategory({ id: newParentId, isArchived: true }),
      ]);
      await expect(useCase.execute({ userId, categoryId, patch: { parentId: newParentId } })).rejects.toThrow(
        CategoryParentArchivedError,
      );

      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValueOnce([
        subcategory,
        buildCategory({ id: newParentId, parentId: oldParentId }),
      ]);
      await expect(useCase.execute({ userId, categoryId, patch: { parentId: newParentId } })).rejects.toThrow(
        CategoryHierarchyDepthExceededError,
      );

      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValueOnce([
        subcategory,
        buildCategory({ id: newParentId, type: CategoryType.INCOME }),
      ]);
      await expect(useCase.execute({ userId, categoryId, patch: { parentId: newParentId } })).rejects.toThrow(
        CategoryParentTypeMismatchError,
      );

      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValueOnce([
        subcategory,
        buildCategory({ id: newParentId, type: CategoryType.EXPENSE }),
      ]);
      categoryRepository.existsActiveByNameAndScope.mockResolvedValueOnce(true);
      await expect(useCase.execute({ userId, categoryId, patch: { parentId: newParentId } })).rejects.toThrow(
        CategoryNameAlreadyExistsError,
      );
    });

    it('blocks moving category under new parent when budget limit would be exceeded', async () => {
      const subcategory = buildCategory({ parentId: oldParentId, type: CategoryType.EXPENSE });
      const newParent = buildCategory({ id: newParentId, parentId: null, type: CategoryType.EXPENSE });
      const conflicts = [
        {
          yearMonth: '2026-12',
          parentCategoryId: newParentId,
          parentLimitCents: 40000,
          projectedChildrenSumCents: 55000,
        },
      ];
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([subcategory, newParent]);
      budgetCategoryLifecyclePort.validateMoveParentForBudgets.mockResolvedValue({
        ok: false,
        conflicts,
      });

      const error = await useCase
        .execute({ userId, categoryId, patch: { parentId: newParentId } })
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(CategoryMoveBudgetLimitExceededError);
      expect((error as CategoryMoveBudgetLimitExceededError).details).toEqual({ conflicts });
      expect(categoryRepository.save).not.toHaveBeenCalled();
      expect(categoryRepository.invalidateUserCache).not.toHaveBeenCalled();
    });
  });
});
