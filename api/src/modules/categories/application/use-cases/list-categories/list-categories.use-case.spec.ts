/* eslint-disable @typescript-eslint/unbound-method */
import { CATEGORY_LIST_MAX_PAGE } from '@/common/models/constants';
import { CategoryType } from '@/common/models/enums';
import { CategoryInvalidListQueryError } from '@/modules/categories/application/errors';
import { ListCategoriesUseCase } from '@/modules/categories/application/use-cases/list-categories/list-categories.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import {
  CategoryTreeItem,
  ICategoryRepository,
} from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';

describe('ListCategoriesUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const rootId = '22222222-2222-4222-a222-222222222222';
  const childId = '33333333-3333-4333-a333-333333333333';

  let useCase: ListCategoriesUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;

  const buildCategory = (id: string, parentId: string | null = null) => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId,
        name: 'cat',
        displayName: 'Cat',
        description: null,
        type: CategoryType.EXPENSE,
        colorToken: null,
        iconKey: null,
        isSystem: false,
        includeInReports: true,
        isArchived: false,
        archivedAt: null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      id,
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
      listManagementCategories: jest.fn().mockResolvedValue({ items: [], total: 0 }),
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

    const module: TestingModule = await Test.createTestingModule({
      providers: [ListCategoriesUseCase, { provide: ICategoryRepository, useValue: categoryRepository }],
    }).compile();

    useCase = module.get(ListCategoriesUseCase);
  });

  describe('execute', () => {
    it('returns tree items paginated by root count with normalized search', async () => {
      const treeItem: CategoryTreeItem = {
        category: buildCategory(rootId, null),
        children: [buildCategory(childId, rootId)],
      };
      categoryRepository.listManagementCategories.mockResolvedValue({ items: [treeItem], total: 25 });

      const output = await useCase.execute({
        userId,
        search: '  Alimentação  ',
        page: 2,
        limit: 10,
      });

      expect(categoryRepository.listManagementCategories).toHaveBeenCalledWith({
        userId,
        includeArchived: false,
        type: undefined,
        search: 'Alimentação',
        normalizedSearch: 'alimentacao',
        page: 2,
        limit: 10,
      });
      expect(output).toEqual({
        items: [treeItem],
        total: 25,
        page: 2,
        limit: 10,
        totalPages: 3,
        hasNextPage: true,
        hasPreviousPage: true,
      });
    });

    it('returns totalPages 0 when total is 0', async () => {
      const output = await useCase.execute({ userId });

      expect(output.totalPages).toBe(0);
      expect(output.hasNextPage).toBe(false);
      expect(output.hasPreviousPage).toBe(false);
    });

    it('rejects technical types and invalid pagination params', async () => {
      await expect(useCase.execute({ userId, type: CategoryType.TRANSFER })).rejects.toThrow(
        CategoryInvalidListQueryError,
      );
      await expect(useCase.execute({ userId, page: 0 })).rejects.toThrow(CategoryInvalidListQueryError);
      await expect(useCase.execute({ userId, page: CATEGORY_LIST_MAX_PAGE + 1 })).rejects.toThrow(
        CategoryInvalidListQueryError,
      );
      await expect(useCase.execute({ userId, limit: 0 })).rejects.toThrow(CategoryInvalidListQueryError);
    });
  });
});
