import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import { TechnicalCategoryCannotBeCreatedError } from '@/modules/categories/domain/errors';
import { CategoryFactory } from '@/modules/categories/domain/factories/category.factory';

describe('CategoryFactory', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const parentId = '22222222-2222-4222-a222-222222222222';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createManualCategory', () => {
    it('creates a manual root category with parentId null by default', () => {
      const category = CategoryFactory.createManualCategory({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });

      expect(category.isSystem).toBe(false);
      expect(category.parentId).toBeNull();
      expect(category.isRoot).toBe(true);
    });

    it('creates a manual subcategory when parentId is provided', () => {
      const category = CategoryFactory.createManualCategory({
        userId,
        parentId,
        displayName: 'Delivery',
        type: CategoryType.EXPENSE,
        includeInReports: false,
      });

      expect(category.isSystem).toBe(false);
      expect(category.parentId).toBe(parentId);
      expect(category.isSubcategory).toBe(true);
      expect(category.includeInReports).toBe(false);
    });

    it('blocks creation of technical categories', () => {
      expect(() =>
        CategoryFactory.createManualCategory({
          userId,
          displayName: 'Transferência',
          type: CategoryType.TRANSFER,
        }),
      ).toThrow(TechnicalCategoryCannotBeCreatedError);

      expect(() =>
        CategoryFactory.createManualCategory({
          userId,
          displayName: 'Ajuste',
          type: CategoryType.ADJUSTMENT,
        }),
      ).toThrow(TechnicalCategoryCannotBeCreatedError);
    });
  });

  describe('createFromDefaultTemplate', () => {
    it('always creates template categories with parentId null', () => {
      const category = CategoryFactory.createFromDefaultTemplate({
        userId,
        template: {
          displayName: 'Moradia',
          type: CategoryType.EXPENSE,
          colorToken: ColorToken.PURPLE,
          iconKey: IconKey.HOME,
          isSystem: false,
          includeInReports: true,
          sortOrder: 10,
        },
      });

      expect(category.parentId).toBeNull();
      expect(category.isRoot).toBe(true);
      expect(category.displayName).toBe('Moradia');
    });
  });
});
