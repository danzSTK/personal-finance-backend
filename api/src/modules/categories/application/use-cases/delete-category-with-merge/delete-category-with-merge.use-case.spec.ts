/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType } from '@/common/models/enums';
import {
  CategoryHasSubcategoriesError,
  CategoryInvalidMergeError,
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
  const manager = {} as EntityManager;

  let useCase: DeleteCategoryWithMergeUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;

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

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeleteCategoryWithMergeUseCase,
        { provide: ICategoryRepository, useValue: categoryRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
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

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith([sourceId, targetId], userId, {
        manager,
      });
      expect(categoryRepository.moveTransactionsToCategory).toHaveBeenCalledWith(sourceId, targetId, userId, {
        manager,
      });
      expect(categoryRepository.delete).toHaveBeenCalledWith(sourceId, userId, { manager });
      expect(categoryRepository.invalidateUserCache).toHaveBeenCalledWith(userId, [sourceId]);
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
