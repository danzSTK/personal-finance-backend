/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType } from '@/common/models/enums';
import {
  CategoryHasActiveSubcategoriesError,
  CategoryNotFoundError,
  CategoryNotManageableApplicationError,
} from '@/modules/categories/application/errors';
import { ArchiveCategoryUseCase } from '@/modules/categories/application/use-cases/archive-category/archive-category.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

describe('ArchiveCategoryUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const categoryId = '22222222-2222-4222-a222-222222222222';
  const parentId = '33333333-3333-4333-a333-333333333333';
  const manager = {} as EntityManager;

  let useCase: ArchiveCategoryUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;

  const buildCategory = (overrides: { parentId?: string | null; isSystem?: boolean; isArchived?: boolean } = {}) => {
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
        isArchived: overrides.isArchived ?? false,
        archivedAt: overrides.isArchived ? now : null,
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
      hasActiveChildren: jest.fn().mockResolvedValue(false),
      hasAnyChildren: jest.fn(),
      findActiveByNameAndScope: jest.fn(),
      findActiveSystemByType: jest.fn(),
      existsActiveByNameAndScope: jest.fn(),
      hasTransactions: jest.fn(),
      moveTransactionsToCategory: jest.fn(),
      save: jest.fn((category: Category) => Promise.resolve(category)),
      delete: jest.fn(),
      invalidateUserCache: jest.fn().mockResolvedValue(undefined),
    };

    const dataSource = {
      transaction: jest.fn(
        async <T>(callback: (txManager: EntityManager) => Promise<T>): Promise<T> => callback(manager),
      ),
    } as unknown as DataSource;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ArchiveCategoryUseCase,
        { provide: ICategoryRepository, useValue: categoryRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();

    useCase = module.get(ArchiveCategoryUseCase);
  });

  describe('execute', () => {
    it('archives a root category when it has no active children and invalidates cache post-commit', async () => {
      const root = buildCategory({ parentId: null });
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(root);
      categoryRepository.hasActiveChildren.mockResolvedValue(false);

      await useCase.execute({ userId, categoryId });

      expect(categoryRepository.hasActiveChildren).toHaveBeenCalledWith(categoryId, userId, { manager });
      expect(root.isArchived).toBe(true);
      expect(categoryRepository.save).toHaveBeenCalledWith(root, { manager });
      expect(categoryRepository.invalidateUserCache).toHaveBeenCalledWith(userId);
    });

    it('archives a subcategory without checking hasActiveChildren', async () => {
      const subcategory = buildCategory({ parentId });
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(subcategory);

      await useCase.execute({ userId, categoryId });

      expect(categoryRepository.hasActiveChildren).not.toHaveBeenCalled();
      expect(subcategory.isArchived).toBe(true);
      expect(categoryRepository.save).toHaveBeenCalledWith(subcategory, { manager });
    });

    it('blocks archiving a root category that has active subcategories', async () => {
      const root = buildCategory({ parentId: null });
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(root);
      categoryRepository.hasActiveChildren.mockResolvedValue(true);

      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryHasActiveSubcategoriesError);
      expect(categoryRepository.save).not.toHaveBeenCalled();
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
