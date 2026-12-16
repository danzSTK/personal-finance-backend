import { AggregateAmountOutOfRangeError } from '@/shared/application';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';
import { BudgetMapper } from '@/modules/budgets/infrastructure/mappers/budget.mapper';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';

describe('BudgetMapper', () => {
  const budgetId = '11111111-1111-4111-a111-111111111111';
  const userId = '22222222-2222-4222-a222-222222222222';
  const categoryId = '33333333-3333-4333-a333-333333333333';
  const createdAt = new Date('2026-12-01T10:00:00.000Z');
  const updatedAt = new Date('2026-12-02T15:30:00.000Z');

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('toDomain and toOrm', () => {
    it('maps round-trip converting bigint string limit_cents to safe integer and back', () => {
      const ormEntity = Object.assign(new BudgetOrmEntity(), {
        id: budgetId,
        user_id: userId,
        category_id: categoryId,
        year_month: '2026-12',
        limit_cents: '50000',
        created_at: createdAt,
        updated_at: updatedAt,
      });

      const domain = BudgetMapper.toDomain(ormEntity);

      expect(domain.id).toBe(budgetId);
      expect(domain.userId).toBe(userId);
      expect(domain.categoryId).toBe(categoryId);
      expect(domain.yearMonth).toBe('2026-12');
      expect(domain.limitCents).toBe(50000);
      expect(domain.createdAt.toISOString()).toBe(createdAt.toISOString());
      expect(domain.updatedAt.toISOString()).toBe(updatedAt.toISOString());

      const ormPayload = BudgetMapper.toOrm(domain);
      expect(ormPayload).toEqual({
        id: budgetId,
        user_id: userId,
        category_id: categoryId,
        year_month: '2026-12',
        limit_cents: '50000',
        created_at: createdAt,
        updated_at: updatedAt,
      });
    });

    it('maps maximum safe integer limit_cents accurately', () => {
      const domain = Budget.reconstitute(
        {
          userId,
          categoryId,
          yearMonth: '2026-12',
          limitCents: Number.MAX_SAFE_INTEGER,
          createdAt,
          updatedAt,
        },
        budgetId,
      );

      const ormPayload = BudgetMapper.toOrm(domain);
      expect(ormPayload.limit_cents).toBe(String(Number.MAX_SAFE_INTEGER));

      const reconstituted = BudgetMapper.toDomain(Object.assign(new BudgetOrmEntity(), ormPayload));
      expect(reconstituted.limitCents).toBe(Number.MAX_SAFE_INTEGER);
    });

    it('throws when persisted limit_cents exceeds Number.MAX_SAFE_INTEGER or is empty', () => {
      const unsafeOrm = Object.assign(new BudgetOrmEntity(), {
        id: budgetId,
        user_id: userId,
        category_id: categoryId,
        year_month: '2026-12',
        limit_cents: '9007199254740992',
        created_at: createdAt,
        updated_at: updatedAt,
      });

      expect(() => BudgetMapper.toDomain(unsafeOrm)).toThrow(AggregateAmountOutOfRangeError);

      const emptyOrm = Object.assign(new BudgetOrmEntity(), {
        ...unsafeOrm,
        limit_cents: '',
      });
      expect(() => BudgetMapper.toDomain(emptyOrm)).toThrow('cannot be an empty string');
    });

    it('throws InvalidBudgetError when persisted limit_cents is non-positive', () => {
      const zeroOrm = Object.assign(new BudgetOrmEntity(), {
        id: budgetId,
        user_id: userId,
        category_id: categoryId,
        year_month: '2026-12',
        limit_cents: '0',
        created_at: createdAt,
        updated_at: updatedAt,
      });

      expect(() => BudgetMapper.toDomain(zeroOrm)).toThrow(InvalidBudgetError);
    });
  });
});
