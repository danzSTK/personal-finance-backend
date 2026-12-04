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
});
