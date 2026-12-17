import { CATEGORY_SORT_ORDER_MAX, CATEGORY_SORT_ORDER_MIN } from '@/common/models/constants';
import { UpdateCategoryDto } from '@/modules/categories/presentation/dto/update-category.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

describe('UpdateCategoryDto', () => {
  const parentId = '11111111-1111-4111-a111-111111111111';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('parentId validation', () => {
    it('accepts a valid UUID parentId', async () => {
      const dto = plainToInstance(UpdateCategoryDto, { parentId });
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
    });

    it('accepts parentId null to promote a subcategory to root', async () => {
      const dto = plainToInstance(UpdateCategoryDto, { parentId: null });
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.parentId).toBeNull();
    });

    it('rejects invalid UUID parentId', async () => {
      const dto = plainToInstance(UpdateCategoryDto, { parentId: 'not-a-uuid' });
      const errors = await validate(dto);

      expect(errors.some(e => e.property === 'parentId')).toBe(true);
    });
  });

  describe('sortOrder validation', () => {
    const validateSortOrder = async (sortOrder: number) => {
      const dto = plainToInstance(UpdateCategoryDto, { sortOrder });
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
