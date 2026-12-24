import { TRANSACTION_LIST_MAX_PAGE, TRANSACTION_LIST_SEARCH_MAX_LENGTH } from '@/common/models/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListTransactionsQueryDto } from './list-transactions.query.dto';

describe('ListTransactionsQueryDto', () => {
  const transformAndValidate = async (payload: Record<string, unknown>) => {
    const dto = plainToInstance(ListTransactionsQueryDto, payload, { enableImplicitConversion: true });
    const errors = await validate(dto);
    return { dto, errors };
  };

  describe('includeSubcategories', () => {
    it('keeps includeSubcategories undefined when omitted', async () => {
      const { dto, errors } = await transformAndValidate({});

      expect(errors).toHaveLength(0);
      expect(dto.includeSubcategories).toBeUndefined();
    });

    it('accepts string "true" and boolean true as boolean true', async () => {
      const fromString = await transformAndValidate({ includeSubcategories: 'true' });
      const fromBoolean = await transformAndValidate({ includeSubcategories: true });

      expect(fromString.errors).toHaveLength(0);
      expect(fromString.dto.includeSubcategories).toBe(true);
      expect(fromBoolean.errors).toHaveLength(0);
      expect(fromBoolean.dto.includeSubcategories).toBe(true);
    });

    it('accepts string "false" and boolean false as boolean false', async () => {
      const fromString = await transformAndValidate({ includeSubcategories: 'false' });
      const fromBoolean = await transformAndValidate({ includeSubcategories: false });

      expect(fromString.errors).toHaveLength(0);
      expect(fromString.dto.includeSubcategories).toBe(false);
      expect(fromBoolean.errors).toHaveLength(0);
      expect(fromBoolean.dto.includeSubcategories).toBe(false);
    });

    it('rejects invalid non-boolean values such as "yes", "1" and "123"', async () => {
      for (const invalidValue of ['yes', '1', '123']) {
        const { errors } = await transformAndValidate({ includeSubcategories: invalidValue });

        expect(errors.length).toBeGreaterThan(0);
        expect(errors.some(error => error.property === 'includeSubcategories')).toBe(true);
      }
    });
  });

  describe('page', () => {
    it('accepts the maximum page and rejects values above it, including 1e18', async () => {
      const atLimit = await transformAndValidate({ page: String(TRANSACTION_LIST_MAX_PAGE) });
      const aboveLimit = await transformAndValidate({ page: String(TRANSACTION_LIST_MAX_PAGE + 1) });
      const huge = await transformAndValidate({ page: '1000000000000000000' });

      expect(atLimit.errors).toHaveLength(0);
      expect(aboveLimit.errors.some(error => error.property === 'page')).toBe(true);
      expect(huge.errors.some(error => error.property === 'page')).toBe(true);
    });
  });

  describe('search', () => {
    it('keeps search undefined when omitted', async () => {
      const { dto, errors } = await transformAndValidate({});

      expect(errors).toHaveLength(0);
      expect(dto.search).toBeUndefined();
    });

    it('trims surrounding whitespace', async () => {
      const { dto, errors } = await transformAndValidate({ search: '  mercado livre  ' });

      expect(errors).toHaveLength(0);
      expect(dto.search).toBe('mercado livre');
    });

    it.each(['', '   ', '\t\n'])('treats blank search %j as absent', async blank => {
      const { dto, errors } = await transformAndValidate({ search: blank });

      expect(errors).toHaveLength(0);
      expect(dto.search).toBeUndefined();
    });

    it('accepts search with exactly the maximum length and rejects one more character', async () => {
      const atLimit = await transformAndValidate({ search: 'a'.repeat(TRANSACTION_LIST_SEARCH_MAX_LENGTH) });
      const aboveLimit = await transformAndValidate({ search: 'a'.repeat(TRANSACTION_LIST_SEARCH_MAX_LENGTH + 1) });

      expect(atLimit.errors).toHaveLength(0);
      expect(aboveLimit.errors.some(error => error.property === 'search')).toBe(true);
    });

    it('measures the maximum length after trimming', async () => {
      const { dto, errors } = await transformAndValidate({
        search: `  ${'a'.repeat(TRANSACTION_LIST_SEARCH_MAX_LENGTH)}  `,
      });

      expect(errors).toHaveLength(0);
      expect(dto.search).toHaveLength(TRANSACTION_LIST_SEARCH_MAX_LENGTH);
    });

    it('rejects repeated search values (array)', async () => {
      const { errors } = await transformAndValidate({ search: ['a', 'b'] });

      expect(errors.some(error => error.property === 'search')).toBe(true);
    });
  });
});
