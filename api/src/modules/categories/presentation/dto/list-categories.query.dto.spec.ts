import { CATEGORY_LIST_MAX_PAGE } from '@/common/models/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListCategoriesQueryDto } from './list-categories.query.dto';

describe('ListCategoriesQueryDto', () => {
  describe('includeArchived', () => {
    it('parses the string false as boolean false', async () => {
      const dto = plainToInstance(
        ListCategoriesQueryDto,
        {
          includeArchived: 'false',
        },
        { enableImplicitConversion: true },
      );

      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.includeArchived).toBe(false);
    });

    it('parses the string true as boolean true', async () => {
      const dto = plainToInstance(
        ListCategoriesQueryDto,
        {
          includeArchived: 'true',
        },
        { enableImplicitConversion: true },
      );

      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.includeArchived).toBe(true);
    });
  });

  describe('page', () => {
    const validatePage = async (page: unknown) => {
      const dto = plainToInstance(ListCategoriesQueryDto, { page }, { enableImplicitConversion: true });
      return validate(dto);
    };

    it('accepts the maximum page and rejects values above it, including 1e18', async () => {
      expect(await validatePage(String(CATEGORY_LIST_MAX_PAGE))).toHaveLength(0);
      expect((await validatePage(String(CATEGORY_LIST_MAX_PAGE + 1))).some(e => e.property === 'page')).toBe(true);
      expect((await validatePage('1000000000000000000')).some(e => e.property === 'page')).toBe(true);
    });
  });
});
