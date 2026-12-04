/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType } from '@/common/models/enums';
import {
  CategoryNameAlreadyExistsError,
  CategoryNotFoundError,
  CategoryNotManageableApplicationError,
  CategoryParentArchivedError,
  CategoryParentNotFoundError,
} from '@/modules/categories/application/errors';
import { UnarchiveCategoryUseCase } from '@/modules/categories/application/use-cases/unarchive-category/unarchive-category.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

describe('UnarchiveCategoryUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const categoryId = '22222222-2222-4222-a222-222222222222';
  const parentId = '33333333-3333-4333-a333-333333333333';
  const manager = {} as EntityManager;

  let useCase: UnarchiveCategoryUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;

  const buildCategory = (
    overrides: {
      id?: string;
      parentId?: string | null;
      isSystem?: boolean;
      isArchived?: boolean;
    } = {},
  ) => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId: overrides.parentId !== undefined ? overrides.parentId : null,
        name: 'delivery',
        displayName: 'Delivery',
        description: null,
        type: CategoryType.EXPENSE,
        colorToken: null,
        iconKey: null,
        isSystem: overrides.isSystem ?? false,
        includeInReports: true,
        isArchived: overrides.isArchived ?? true,
        archivedAt: (overrides.isArchived ?? true) ? now : null,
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
      hasAnyChildren: jest.fn(),
      findActiveByNameAndScope: jest.fn(),
      findActiveSystemByType: jest.fn(),
      existsActiveByNameAndScope: jest.fn().mockResolvedValue(false),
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
        UnarchiveCategoryUseCase,
        { provide: ICategoryRepository, useValue: categoryRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();

    useCase = module.get(UnarchiveCategoryUseCase);
  });

  describe('execute', () => {
    it('unarchives a root category checking scope uniqueness with parentId null', async () => {
      const root = buildCategory({ parentId: null, isArchived: true });
      categoryRepository.findByIdAndUserId.mockResolvedValue(root);
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(root);

      await useCase.execute({ userId, categoryId });

      expect(categoryRepository.existsActiveByNameAndScope).toHaveBeenCalledWith(
        userId,
        CategoryType.EXPENSE,
        null,
        'delivery',
        categoryId,
        { manager },
      );
      expect(root.isArchived).toBe(false);
      expect(categoryRepository.save).toHaveBeenCalledWith(root, { manager });
      expect(categoryRepository.invalidateUserCache).toHaveBeenCalledWith(userId);
    });

    it('unarchives a subcategory when parent is active and locks [categoryId, parentId]', async () => {
      const subcategory = buildCategory({ id: categoryId, parentId, isArchived: true });
      const activeParent = buildCategory({ id: parentId, parentId: null, isArchived: false });
      categoryRepository.findByIdAndUserId.mockResolvedValue(subcategory);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([subcategory, activeParent]);

      await useCase.execute({ userId, categoryId });

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith([categoryId, parentId], userId, {
        manager,
      });
      expect(subcategory.isArchived).toBe(false);
      expect(categoryRepository.invalidateUserCache).toHaveBeenCalledWith(userId);
    });

    it('blocks unarchiving a subcategory while its parent is archived', async () => {
      const subcategory = buildCategory({ id: categoryId, parentId, isArchived: true });
      const archivedParent = buildCategory({ id: parentId, parentId: null, isArchived: true });
      categoryRepository.findByIdAndUserId.mockResolvedValue(subcategory);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([subcategory, archivedParent]);

      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryParentArchivedError);
      expect(categoryRepository.save).not.toHaveBeenCalled();
    });

    it('throws CategoryParentNotFoundError if parent is missing or non-manageable', async () => {
      const subcategory = buildCategory({ id: categoryId, parentId, isArchived: true });
      categoryRepository.findByIdAndUserId.mockResolvedValue(subcategory);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([subcategory]);

      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryParentNotFoundError);
    });

    it('throws CategoryNameAlreadyExistsError when active category with same name exists in scope', async () => {
      const root = buildCategory({ parentId: null, isArchived: true });
      categoryRepository.findByIdAndUserId.mockResolvedValue(root);
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(root);
      categoryRepository.existsActiveByNameAndScope.mockResolvedValue(true);

      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryNameAlreadyExistsError);
    });

    it('throws CategoryNotFoundError and CategoryNotManageableApplicationError appropriately', async () => {
      categoryRepository.findByIdAndUserId.mockResolvedValueOnce(null);
      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryNotFoundError);

      const systemCat = buildCategory({ isSystem: true });
      categoryRepository.findByIdAndUserId.mockResolvedValueOnce(systemCat);
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValueOnce(systemCat);
      await expect(useCase.execute({ userId, categoryId })).rejects.toThrow(CategoryNotManageableApplicationError);
    });
  });
});
