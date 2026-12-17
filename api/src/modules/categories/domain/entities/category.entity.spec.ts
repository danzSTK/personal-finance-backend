import { CATEGORY_SORT_ORDER_MAX } from '@/common/models/constants';
import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { CategoryNotManageableError, InvalidCategoryError } from '@/modules/categories/domain/errors';

describe('Category', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const categoryId = '22222222-2222-4222-a222-222222222222';
  const parentId = '33333333-3333-4333-a333-333333333333';
  const anotherParentId = '44444444-4444-4444-a444-444444444444';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('creates a root category when parentId is omitted or null', () => {
      const category = Category.create(
        {
          userId,
          displayName: 'Alimentação',
          type: CategoryType.EXPENSE,
          colorToken: ColorToken.ORANGE,
          iconKey: IconKey.UTENSILS,
        },
        categoryId,
      );

      expect(category.id).toBe(categoryId);
      expect(category.parentId).toBeNull();
      expect(category.isRoot).toBe(true);
      expect(category.isSubcategory).toBe(false);
    });

    it('creates a subcategory when parentId is provided', () => {
      const category = Category.create(
        {
          userId,
          parentId,
          displayName: 'Restaurantes',
          type: CategoryType.EXPENSE,
        },
        categoryId,
      );

      expect(category.id).toBe(categoryId);
      expect(category.parentId).toBe(parentId);
      expect(category.isRoot).toBe(false);
      expect(category.isSubcategory).toBe(true);
    });

    it('rejects self-parenting on creation', () => {
      expect(() =>
        Category.create(
          {
            userId,
            parentId: categoryId,
            displayName: 'Auto Pai',
            type: CategoryType.EXPENSE,
          },
          categoryId,
        ),
      ).toThrow(InvalidCategoryError);
    });

    it('rejects parentId on system categories', () => {
      expect(() =>
        Category.create(
          {
            userId,
            parentId,
            displayName: 'Sistema',
            type: CategoryType.EXPENSE,
            isSystem: true,
          },
          categoryId,
        ),
      ).toThrow(InvalidCategoryError);
    });

    it('rejects parentId on technical categories', () => {
      expect(() =>
        Category.create(
          {
            userId,
            parentId,
            displayName: 'Transferência',
            type: CategoryType.TRANSFER,
          },
          categoryId,
        ),
      ).toThrow(InvalidCategoryError);

      expect(() =>
        Category.create(
          {
            userId,
            parentId,
            displayName: 'Ajuste',
            type: CategoryType.ADJUSTMENT,
          },
          categoryId,
        ),
      ).toThrow(InvalidCategoryError);
    });
  });

  describe('sortOrder bounds', () => {
    const createWithSortOrder = (sortOrder: number) =>
      Category.create({ userId, displayName: 'Alimentação', type: CategoryType.EXPENSE, sortOrder }, categoryId);

    it('accepts 0 and the PostgreSQL integer maximum on create and changeSortOrder', () => {
      expect(createWithSortOrder(0).sortOrder).toBe(0);
      expect(createWithSortOrder(CATEGORY_SORT_ORDER_MAX).sortOrder).toBe(CATEGORY_SORT_ORDER_MAX);

      const category = createWithSortOrder(1);
      category.changeSortOrder(CATEGORY_SORT_ORDER_MAX);
      expect(category.sortOrder).toBe(CATEGORY_SORT_ORDER_MAX);
    });

    it('rejects values above the PostgreSQL integer maximum, negatives and non-integers', () => {
      expect(() => createWithSortOrder(2 ** 31)).toThrow(InvalidCategoryError);
      expect(() => createWithSortOrder(-1)).toThrow(InvalidCategoryError);
      expect(() => createWithSortOrder(1.5)).toThrow(InvalidCategoryError);
      expect(() => createWithSortOrder(1).changeSortOrder(2 ** 31)).toThrow(InvalidCategoryError);
    });
  });

  describe('changeParentId', () => {
    it('promotes a subcategory to root when changing parentId to null', () => {
      const category = Category.create(
        {
          userId,
          parentId,
          displayName: 'Restaurantes',
          type: CategoryType.EXPENSE,
        },
        categoryId,
      );

      category.changeParentId(null);

      expect(category.parentId).toBeNull();
      expect(category.isRoot).toBe(true);
      expect(category.isSubcategory).toBe(false);
    });

    it('moves a subcategory to another parent', () => {
      const category = Category.create(
        {
          userId,
          parentId,
          displayName: 'Restaurantes',
          type: CategoryType.EXPENSE,
        },
        categoryId,
      );

      category.changeParentId(anotherParentId);

      expect(category.parentId).toBe(anotherParentId);
      expect(category.isRoot).toBe(false);
      expect(category.isSubcategory).toBe(true);
    });

    it('rejects self-parenting when calling changeParentId', () => {
      const category = Category.create(
        {
          userId,
          displayName: 'Alimentação',
          type: CategoryType.EXPENSE,
        },
        categoryId,
      );

      expect(() => category.changeParentId(categoryId)).toThrow(InvalidCategoryError);
    });

    it('rejects changeParentId on archived categories', () => {
      const category = Category.create(
        {
          userId,
          parentId,
          displayName: 'Restaurantes',
          type: CategoryType.EXPENSE,
        },
        categoryId,
      );
      category.archive();

      expect(() => category.changeParentId(anotherParentId)).toThrow(CategoryNotManageableError);
    });

    it('rejects changeParentId on system and technical categories', () => {
      const systemCategory = Category.create(
        {
          userId,
          displayName: 'Sistema',
          type: CategoryType.EXPENSE,
          isSystem: true,
        },
        categoryId,
      );

      const technicalCategory = Category.create(
        {
          userId,
          displayName: 'Transferência',
          type: CategoryType.TRANSFER,
          isSystem: false,
        },
        categoryId,
      );

      expect(() => systemCategory.changeParentId(parentId)).toThrow(CategoryNotManageableError);
      expect(() => technicalCategory.changeParentId(parentId)).toThrow(CategoryNotManageableError);
    });
  });
});
