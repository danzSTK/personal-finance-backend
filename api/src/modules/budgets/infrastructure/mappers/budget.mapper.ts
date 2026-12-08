import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';
import { toSafeCents } from '@/modules/budgets/infrastructure/utils/safe-cents.util';

export class BudgetMapper {
  static toDomain(entity: BudgetOrmEntity): Budget {
    const limitCents = toSafeCents(entity.limit_cents, 'BudgetOrmEntity.limit_cents');

    return Budget.reconstitute(
      {
        userId: entity.user_id,
        categoryId: entity.category_id,
        yearMonth: entity.year_month,
        limitCents,
        createdAt: entity.created_at,
        updatedAt: entity.updated_at,
      },
      entity.id,
    );
  }

  static toOrm(budget: Budget): Partial<BudgetOrmEntity> {
    return {
      id: budget.id,
      user_id: budget.userId,
      category_id: budget.categoryId,
      year_month: budget.yearMonth,
      limit_cents: budget.limitCents.toString(),
      created_at: budget.createdAt,
      updated_at: budget.updatedAt,
    };
  }
}
