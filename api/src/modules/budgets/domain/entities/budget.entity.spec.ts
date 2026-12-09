import { BUDGET_LIMIT_CENTS_MAX } from '@/common/models/constants';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';

describe('Budget', () => {
  const budgetId = '11111111-1111-4111-a111-111111111111';
  const userId = '22222222-2222-4222-a222-222222222222';
  const categoryId = '33333333-3333-4333-a333-333333333333';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('creates a valid budget with safe integer limitCents and valid yearMonth', () => {
      const budget = Budget.create(
        {
          userId,
          categoryId,
          yearMonth: '2026-12',
          limitCents: 50000,
        },
        budgetId,
      );

      expect(budget.id).toBe(budgetId);
      expect(budget.userId).toBe(userId);
      expect(budget.categoryId).toBe(categoryId);
      expect(budget.yearMonth).toBe('2026-12');
      expect(budget.limitCents).toBe(50000);
      expect(budget.createdAt).toBeInstanceOf(Date);
      expect(budget.updatedAt).toBeInstanceOf(Date);
    });

    it('accepts minimum and maximum safe integer limitCents bounds', () => {
      const minBudget = Budget.create(
        {
          userId,
          categoryId,
          yearMonth: '1000-01',
          limitCents: 1,
        },
        budgetId,
      );
      const maxBudget = Budget.create(
        {
          userId,
          categoryId,
          yearMonth: '9999-12',
          limitCents: BUDGET_LIMIT_CENTS_MAX,
        },
        budgetId,
      );

      expect(minBudget.limitCents).toBe(1);
      expect(maxBudget.limitCents).toBe(Number.MAX_SAFE_INTEGER);
    });

    it('rejects empty id, userId, or categoryId', () => {
      expect(() =>
        Budget.create(
          {
            userId,
            categoryId,
            yearMonth: '2026-12',
            limitCents: 1000,
          },
          '   ',
        ),
      ).toThrow(InvalidBudgetError);

      expect(() =>
        Budget.create(
          {
            userId: '',
            categoryId,
            yearMonth: '2026-12',
            limitCents: 1000,
          },
          budgetId,
        ),
      ).toThrow(InvalidBudgetError);

      expect(() =>
        Budget.create(
          {
            userId,
            categoryId: '  ',
            yearMonth: '2026-12',
            limitCents: 1000,
          },
          budgetId,
        ),
      ).toThrow(InvalidBudgetError);
    });

    it.each(['0000-01', '2026-00', '2026-13', '2026-1', 'abcd-01', '2026-12-01', ''])(
      'rejects invalid yearMonth "%s"',
      invalidYearMonth => {
        expect(() =>
          Budget.create(
            {
              userId,
              categoryId,
              yearMonth: invalidYearMonth,
              limitCents: 1000,
            },
            budgetId,
          ),
        ).toThrow(InvalidBudgetError);
      },
    );

    it.each([0, -100, 10.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
      'rejects invalid limitCents %s',
      invalidLimitCents => {
        expect(() =>
          Budget.create(
            {
              userId,
              categoryId,
              yearMonth: '2026-12',
              limitCents: invalidLimitCents,
            },
            budgetId,
          ),
        ).toThrow(InvalidBudgetError);
      },
    );
  });

  describe('reconstitute', () => {
    it('reconstitutes budget preserving exact persisted timestamps', () => {
      const createdAt = new Date('2026-01-10T10:00:00.000Z');
      const updatedAt = new Date('2026-02-15T14:30:00.000Z');

      const budget = Budget.reconstitute(
        {
          userId,
          categoryId,
          yearMonth: '2026-01',
          limitCents: 75000,
          createdAt,
          updatedAt,
        },
        budgetId,
      );

      expect(budget.id).toBe(budgetId);
      expect(budget.limitCents).toBe(75000);
      expect(budget.createdAt.toISOString()).toBe(createdAt.toISOString());
      expect(budget.updatedAt.toISOString()).toBe(updatedAt.toISOString());
    });
  });

  describe('changeLimit', () => {
    it('updates limitCents and refreshes updatedAt while keeping createdAt unchanged', () => {
      const createdAt = new Date('2026-01-10T10:00:00.000Z');
      const updatedAt = new Date('2026-01-10T10:00:00.000Z');
      const budget = Budget.reconstitute(
        {
          userId,
          categoryId,
          yearMonth: '2026-12',
          limitCents: 50000,
          createdAt,
          updatedAt,
        },
        budgetId,
      );

      budget.changeLimit(80000);

      expect(budget.limitCents).toBe(80000);
      expect(budget.createdAt.toISOString()).toBe(createdAt.toISOString());
      expect(budget.updatedAt.getTime()).toBeGreaterThanOrEqual(updatedAt.getTime());
    });

    it.each([0, -1, 12.34, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
      'rejects invalid newLimitCents %s without mutating existing limit',
      invalidLimitCents => {
        const budget = Budget.create(
          {
            userId,
            categoryId,
            yearMonth: '2026-12',
            limitCents: 50000,
          },
          budgetId,
        );

        expect(() => budget.changeLimit(invalidLimitCents)).toThrow(InvalidBudgetError);
        expect(budget.limitCents).toBe(50000);
      },
    );
  });
});
