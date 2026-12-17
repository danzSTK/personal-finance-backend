import { CATEGORY_SORT_ORDER_MAX, CATEGORY_SORT_ORDER_MIN } from '@/common/models/constants';
import { CategoryType } from '@/common/models/enums';
import { CreateCategoryDto } from '@/modules/categories/presentation/dto/create-category.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

describe('CreateCategoryDto', () => {
  const parentId = '11111111-1111-4111-a111-111111111111';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('parentId and conditional type validation', () => {
    it('allows omitting type when valid parentId is provided', async () => {
      const dto = plainToInstance(CreateCategoryDto, {
        parentId,
        displayName: 'Delivery',
      });

      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
    });

    it('requires type when parentId is omitted or null', async () => {
      const withoutParent = plainToInstance(CreateCategoryDto, {
        displayName: 'Alimentação',
      });
      const nullParent = plainToInstance(CreateCategoryDto, {
        parentId: null,
        displayName: 'Alimentação',
      });

      expect((await validate(withoutParent)).some(e => e.property === 'type')).toBe(true);
      expect((await validate(nullParent)).some(e => e.property === 'type')).toBe(true);
    });

    it('validates type when provided alongside parentId and rejects technical types', async () => {
      const valid = plainToInstance(CreateCategoryDto, {
        parentId,
        displayName: 'Delivery',
        type: CategoryType.EXPENSE,
      });
      const invalid = plainToInstance(CreateCategoryDto, {
        parentId,
        displayName: 'Delivery',
        type: CategoryType.TRANSFER,
      });

      expect(await validate(valid)).toHaveLength(0);
      expect((await validate(invalid)).some(e => e.property === 'type')).toBe(true);
    });

    it('rejects non-UUID parentId', async () => {
      const dto = plainToInstance(CreateCategoryDto, {
        parentId: 'invalid-uuid',
        displayName: 'Delivery',
      });

      const errors = await validate(dto);

      expect(errors.some(e => e.property === 'parentId')).toBe(true);
    });
  });

  describe('sortOrder validation', () => {
    const validateSortOrder = async (sortOrder: number) => {
      const dto = plainToInstance(CreateCategoryDto, {
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
        sortOrder,
      });
      return validate(dto);
    };

    it('accepts the PostgreSQL integer bounds', async () => {
      expect(await validateSortOrder(CATEGORY_SORT_ORDER_MIN)).toHaveLength(0);
      expect(await validateSortOrder(CATEGORY_SORT_ORDER_MAX)).toHaveLength(0);
    });

    it('rejects values above the PostgreSQL integer maximum and below zero', async () => {
      expect((await validateSortOrder(CATEGORY_SORT_ORDER_MAX + 1)).some(e => e.property === 'sortOrder')).toBe(true);
      expect((await validateSortOrder(-1)).some(e => e.property === 'sortOrder')).toBe(true);
    });
  });
});
