import { CopyBudgetsDto } from '@/modules/budgets/presentation/dto/copy-budgets.dto';
import { CreateBudgetDto } from '@/modules/budgets/presentation/dto/create-budget.dto';
import { GetBudgetsQueryDto } from '@/modules/budgets/presentation/dto/get-budgets-query.dto';
import { UpdateBudgetDto } from '@/modules/budgets/presentation/dto/update-budget.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

describe('Budget Request DTOs', () => {
  const validCategoryId = '11111111-1111-4111-a111-111111111111';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('CreateBudgetDto', () => {
    it('accepts valid categoryId, yearMonth, and positive integer limitCents', async () => {
      const dto = plainToInstance(CreateBudgetDto, {
        categoryId: validCategoryId,
        yearMonth: '2026-12',
        limitCents: 50000,
      });

      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
    });

    it('rejects invalid yearMonth such as 0000-01, 2026-13, or 2026-1', async () => {
      for (const yearMonth of ['0000-01', '2026-13', '2026-1', '2026-00']) {
        const dto = plainToInstance(CreateBudgetDto, {
          categoryId: validCategoryId,
          yearMonth,
          limitCents: 50000,
        });

        const errors = await validate(dto);
        expect(errors.some(e => e.property === 'yearMonth')).toBe(true);
      }
    });

    it('rejects zero, negative, fractional, or non-UUID categoryId', async () => {
      const invalidLimit = plainToInstance(CreateBudgetDto, {
        categoryId: validCategoryId,
        yearMonth: '2026-12',
        limitCents: 0,
      });
      const fractionalLimit = plainToInstance(CreateBudgetDto, {
        categoryId: validCategoryId,
        yearMonth: '2026-12',
        limitCents: 100.5,
      });
      const invalidCategory = plainToInstance(CreateBudgetDto, {
        categoryId: 'not-a-uuid',
        yearMonth: '2026-12',
        limitCents: 10000,
      });

      expect((await validate(invalidLimit)).some(e => e.property === 'limitCents')).toBe(true);
      expect((await validate(fractionalLimit)).some(e => e.property === 'limitCents')).toBe(true);
      expect((await validate(invalidCategory)).some(e => e.property === 'categoryId')).toBe(true);
    });
  });

  describe('UpdateBudgetDto', () => {
    it('validates positive integer limitCents', async () => {
      const valid = plainToInstance(UpdateBudgetDto, { limitCents: 75000 });
      const invalid = plainToInstance(UpdateBudgetDto, { limitCents: -10 });

      expect(await validate(valid)).toHaveLength(0);
      expect((await validate(invalid)).some(e => e.property === 'limitCents')).toBe(true);
    });
  });

  describe('CopyBudgetsDto', () => {
    it('validates sourceYearMonth and targetYearMonth strictly', async () => {
      const valid = plainToInstance(CopyBudgetsDto, {
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
      });
      const invalid = plainToInstance(CopyBudgetsDto, {
        sourceYearMonth: '0000-01',
        targetYearMonth: '2027-13',
      });

      expect(await validate(valid)).toHaveLength(0);
      expect((await validate(invalid)).map(e => e.property)).toEqual(
        expect.arrayContaining(['sourceYearMonth', 'targetYearMonth']),
      );
    });
  });

  describe('GetBudgetsQueryDto', () => {
    it('allows omitted yearMonth and validates when provided', async () => {
      const empty = plainToInstance(GetBudgetsQueryDto, {});
      const valid = plainToInstance(GetBudgetsQueryDto, { yearMonth: '2026-12' });
      const invalid = plainToInstance(GetBudgetsQueryDto, { yearMonth: '2026-99' });

      expect(await validate(empty)).toHaveLength(0);
      expect(await validate(valid)).toHaveLength(0);
      expect((await validate(invalid)).some(e => e.property === 'yearMonth')).toBe(true);
    });
  });
});
