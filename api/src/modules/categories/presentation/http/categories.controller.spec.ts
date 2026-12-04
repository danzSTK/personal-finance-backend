/* eslint-disable @typescript-eslint/unbound-method */
import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import { ArchiveCategoryUseCase } from '@/modules/categories/application/use-cases/archive-category/archive-category.use-case';
import { CreateCategoryUseCase } from '@/modules/categories/application/use-cases/create-category/create-category.use-case';
import { DeleteCategoryWithMergeUseCase } from '@/modules/categories/application/use-cases/delete-category-with-merge/delete-category-with-merge.use-case';
import { DeleteCategoryUseCase } from '@/modules/categories/application/use-cases/delete-category/delete-category.use-case';
import { GetCategoryMetadataUseCase } from '@/modules/categories/application/use-cases/get-category-metadata/get-category-metadata.use-case';
import { GetCategoryUseCase } from '@/modules/categories/application/use-cases/get-category/get-category.use-case';
import { ListCategoriesUseCase } from '@/modules/categories/application/use-cases/list-categories/list-categories.use-case';
import { UnarchiveCategoryUseCase } from '@/modules/categories/application/use-cases/unarchive-category/unarchive-category.use-case';
import { UpdateCategoryUseCase } from '@/modules/categories/application/use-cases/update-category/update-category.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { CategoriesController } from '@/modules/categories/presentation/http/categories.controller';
import { User } from '@/modules/users/domain/entities/user.entity';

describe('CategoriesController', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const rootId = '22222222-2222-4222-a222-222222222222';
  const childId = '33333333-3333-4333-a333-333333333333';
  const currentUser = { id: userId } as User;

  let controller: CategoriesController;
  let createCategoryUseCase: jest.Mocked<CreateCategoryUseCase>;
  let listCategoriesUseCase: jest.Mocked<ListCategoriesUseCase>;
  let getCategoryUseCase: jest.Mocked<GetCategoryUseCase>;
  let updateCategoryUseCase: jest.Mocked<UpdateCategoryUseCase>;
  let archiveCategoryUseCase: jest.Mocked<ArchiveCategoryUseCase>;
  let unarchiveCategoryUseCase: jest.Mocked<UnarchiveCategoryUseCase>;
  let deleteCategoryUseCase: jest.Mocked<DeleteCategoryUseCase>;
  let deleteCategoryWithMergeUseCase: jest.Mocked<DeleteCategoryWithMergeUseCase>;
  let getCategoryMetadataUseCase: jest.Mocked<GetCategoryMetadataUseCase>;

  const buildCategory = (id: string, parentId: string | null = null) => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId,
        name: parentId ? 'delivery' : 'alimentacao',
        displayName: parentId ? 'Delivery' : 'Alimentação',
        description: null,
        type: CategoryType.EXPENSE,
        colorToken: parentId ? null : ColorToken.EMERALD,
        iconKey: parentId ? null : IconKey.UTENSILS,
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

  beforeEach(() => {
    jest.clearAllMocks();

    createCategoryUseCase = { execute: jest.fn() } as unknown as jest.Mocked<CreateCategoryUseCase>;
    listCategoriesUseCase = { execute: jest.fn() } as unknown as jest.Mocked<ListCategoriesUseCase>;
    getCategoryUseCase = { execute: jest.fn() } as unknown as jest.Mocked<GetCategoryUseCase>;
    updateCategoryUseCase = { execute: jest.fn() } as unknown as jest.Mocked<UpdateCategoryUseCase>;
    archiveCategoryUseCase = { execute: jest.fn() } as unknown as jest.Mocked<ArchiveCategoryUseCase>;
    unarchiveCategoryUseCase = { execute: jest.fn() } as unknown as jest.Mocked<UnarchiveCategoryUseCase>;
    deleteCategoryUseCase = { execute: jest.fn() } as unknown as jest.Mocked<DeleteCategoryUseCase>;
    deleteCategoryWithMergeUseCase = { execute: jest.fn() } as unknown as jest.Mocked<DeleteCategoryWithMergeUseCase>;
    getCategoryMetadataUseCase = { execute: jest.fn() } as unknown as jest.Mocked<GetCategoryMetadataUseCase>;

    controller = new CategoriesController(
      createCategoryUseCase,
      listCategoriesUseCase,
      getCategoryUseCase,
      updateCategoryUseCase,
      archiveCategoryUseCase,
      unarchiveCategoryUseCase,
      deleteCategoryUseCase,
      deleteCategoryWithMergeUseCase,
      getCategoryMetadataUseCase,
    );
  });

  describe('create', () => {
    it('forwards parentId and optional type and returns flat CategoryResponseDto with parentId', async () => {
      const subcategory = buildCategory(childId, rootId);
      createCategoryUseCase.execute.mockResolvedValue(subcategory);

      const result = await controller.create(currentUser, {
        parentId: rootId,
        displayName: 'Delivery',
      });

      expect(createCategoryUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          parentId: rootId,
          displayName: 'Delivery',
          type: undefined,
        }),
      );
      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.CATEGORY_ITEM);
      expect(result.id).toBe(childId);
      expect(result.parentId).toBe(rootId);
      expect('children' in result).toBe(false);
    });
  });

  describe('list', () => {
    it('maps root tree items with children[] into ListCategoriesResponseDto', async () => {
      const root = buildCategory(rootId, null);
      const child = buildCategory(childId, rootId);
      listCategoriesUseCase.execute.mockResolvedValue({
        items: [{ category: root, children: [child] }],
        total: 1,
        page: 1,
        limit: 20,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      });

      const result = await controller.list(currentUser, {});

      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.CATEGORY_LIST);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].object).toBe(RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM);
      expect(result.data[0].id).toBe(rootId);
      expect(result.data[0].parentId).toBeNull();
      expect(result.data[0].children).toHaveLength(1);
      expect(result.data[0].children[0].object).toBe(RESPONSE_OBJECT_TYPES.CATEGORY_ITEM);
      expect(result.data[0].children[0].id).toBe(childId);
      expect(result.data[0].children[0].parentId).toBe(rootId);
      expect(result.meta.total).toBe(1);
    });
  });

  describe('getById', () => {
    it('forwards includeArchived and returns children[] for root category', async () => {
      const root = buildCategory(rootId, null);
      const child = buildCategory(childId, rootId);
      getCategoryUseCase.execute.mockResolvedValue({ category: root, children: [child] });

      const result = await controller.getById(currentUser, rootId, { includeArchived: true });

      expect(getCategoryUseCase.execute).toHaveBeenCalledWith({
        userId,
        categoryId: rootId,
        includeArchived: true,
      });
      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM);
      if (result.object !== RESPONSE_OBJECT_TYPES.CATEGORY_TREE_ITEM) {
        throw new Error('Expected category.tree_item response');
      }
      expect(result.id).toBe(rootId);
      expect(result.parentId).toBeNull();
      expect(result.children).toHaveLength(1);
      expect(result.children[0].object).toBe(RESPONSE_OBJECT_TYPES.CATEGORY_ITEM);
      expect(result.children[0].id).toBe(childId);
    });

    it('omits children key when category is a subcategory', async () => {
      const subcategory = buildCategory(childId, rootId);
      getCategoryUseCase.execute.mockResolvedValue({ category: subcategory });

      const result = await controller.getById(currentUser, childId, {});

      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.CATEGORY_ITEM);
      expect(result.id).toBe(childId);
      expect(result.parentId).toBe(rootId);
      expect('children' in result).toBe(false);
    });
  });

  describe('update', () => {
    it('forwards parentId patch and returns flat CategoryResponseDto', async () => {
      const promoted = buildCategory(childId, null);
      updateCategoryUseCase.execute.mockResolvedValue(promoted);

      const result = await controller.update(currentUser, childId, { parentId: null });

      expect(updateCategoryUseCase.execute).toHaveBeenCalledWith({
        userId,
        categoryId: childId,
        patch: { parentId: null },
      });
      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.CATEGORY_ITEM);
      expect(result.parentId).toBeNull();
    });
  });
});
