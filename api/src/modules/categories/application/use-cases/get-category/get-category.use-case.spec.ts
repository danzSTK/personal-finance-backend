/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType } from '@/common/models/enums';
import { CategoryNotFoundError } from '@/modules/categories/application/errors';
import { GetCategoryUseCase } from '@/modules/categories/application/use-cases/get-category/get-category.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';

describe('GetCategoryUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const rootId = '22222222-2222-4222-a222-222222222222';
  const childId = '33333333-3333-4333-a333-333333333333';

  let useCase: GetCategoryUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;

  const buildCategory = (
    overrides: {
      id?: string;
      parentId?: string | null;
      isArchived?: boolean;
      isSystem?: boolean;
      type?: CategoryType;
    } = {},
  ) => {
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
      overrides.id ?? rootId,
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
      listChildrenByParentId: jest.fn().mockResolvedValue([]),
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
      providers: [GetCategoryUseCase, { provide: ICategoryRepository, useValue: categoryRepository }],
    }).compile();

    useCase = module.get(GetCategoryUseCase);
  });

  describe('execute', () => {
    it('returns children for active root category using includeArchived=false by default', async () => {
      const root = buildCategory({ id: rootId, parentId: null, isArchived: false });
      const child = buildCategory({ id: childId, parentId: rootId });
      categoryRepository.findByIdAndUserId.mockResolvedValue(root);
      categoryRepository.listChildrenByParentId.mockResolvedValue([child]);

      const output = await useCase.execute({ userId, categoryId: rootId });

      expect(categoryRepository.listChildrenByParentId).toHaveBeenCalledWith(rootId, userId, false);
      expect(output).toEqual({ category: root, children: [child] });
    });

    it('defaults includeArchived to true when the root category itself is archived', async () => {
      const archivedRoot = buildCategory({ id: rootId, parentId: null, isArchived: true });
      const archivedChild = buildCategory({ id: childId, parentId: rootId, isArchived: true });
      categoryRepository.findByIdAndUserId.mockResolvedValue(archivedRoot);
      categoryRepository.listChildrenByParentId.mockResolvedValue([archivedChild]);

      const output = await useCase.execute({ userId, categoryId: rootId });

      expect(categoryRepository.listChildrenByParentId).toHaveBeenCalledWith(rootId, userId, true);
      expect(output).toEqual({ category: archivedRoot, children: [archivedChild] });
    });

    it('respects explicit includeArchived override for root category', async () => {
      const archivedRoot = buildCategory({ id: rootId, parentId: null, isArchived: true });
      categoryRepository.findByIdAndUserId.mockResolvedValue(archivedRoot);

      await useCase.execute({ userId, categoryId: rootId, includeArchived: false });

      expect(categoryRepository.listChildrenByParentId).toHaveBeenCalledWith(rootId, userId, false);
    });

    it('omits children property for subcategory without querying listChildrenByParentId', async () => {
      const subcategory = buildCategory({ id: childId, parentId: rootId });
      categoryRepository.findByIdAndUserId.mockResolvedValue(subcategory);

      const output = await useCase.execute({ userId, categoryId: childId });

      expect(categoryRepository.listChildrenByParentId).not.toHaveBeenCalled();
      expect(output).toEqual({ category: subcategory });
      expect('children' in output).toBe(false);
    });

    it('throws CategoryNotFoundError for missing, system, or technical categories', async () => {
      categoryRepository.findByIdAndUserId.mockResolvedValueOnce(null);
      await expect(useCase.execute({ userId, categoryId: rootId })).rejects.toThrow(CategoryNotFoundError);

      categoryRepository.findByIdAndUserId.mockResolvedValueOnce(buildCategory({ isSystem: true }));
      await expect(useCase.execute({ userId, categoryId: rootId })).rejects.toThrow(CategoryNotFoundError);

      categoryRepository.findByIdAndUserId.mockResolvedValueOnce(buildCategory({ type: CategoryType.TRANSFER }));
      await expect(useCase.execute({ userId, categoryId: rootId })).rejects.toThrow(CategoryNotFoundError);
    });
  });
});
