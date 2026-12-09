import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories/budget.repository.interface';
import { BudgetMapper } from '@/modules/budgets/infrastructure/mappers/budget.mapper';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';
import { toSafeCents } from '@/modules/budgets/infrastructure/utils/safe-cents.util';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

@Injectable()
export class BudgetRepository implements IBudgetRepository {
  constructor(
    @InjectRepository(BudgetOrmEntity)
    private readonly budgetRepository: Repository<BudgetOrmEntity>,
  ) {}

  async findByIdAndUserId(budgetId: string, userId: string, options?: IRepositoryOptions): Promise<Budget | null> {
    const entity = await this.getRepository(options).findOne({
      where: {
        id: budgetId,
        user_id: userId,
      },
    });

    return entity ? BudgetMapper.toDomain(entity) : null;
  }

  async findByIdAndUserIdForUpdate(
    budgetId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<Budget | null> {
    const entity = await options.manager.getRepository(BudgetOrmEntity).findOne({
      where: {
        id: budgetId,
        user_id: userId,
      },
      lock: {
        mode: 'pessimistic_write',
      },
    });

    return entity ? BudgetMapper.toDomain(entity) : null;
  }

  async findByUserCategoryAndMonth(
    userId: string,
    categoryId: string,
    yearMonth: string,
    options?: IRepositoryOptions,
  ): Promise<Budget | null> {
    const entity = await this.getRepository(options).findOne({
      where: {
        user_id: userId,
        category_id: categoryId,
        year_month: yearMonth,
      },
    });

    return entity ? BudgetMapper.toDomain(entity) : null;
  }

  async listByUserAndMonth(userId: string, yearMonth: string, options?: IRepositoryOptions): Promise<Budget[]> {
    const entities = await this.getRepository(options).find({
      where: {
        user_id: userId,
        year_month: yearMonth,
      },
      order: {
        category_id: 'ASC',
      },
    });

    return entities.map(entity => BudgetMapper.toDomain(entity));
  }

  async sumChildrenLimitsByParentAndMonth(
    userId: string,
    parentCategoryId: string,
    yearMonth: string,
    excludeBudgetId?: string,
    options?: IRepositoryOptions,
  ): Promise<number> {
    const queryBuilder = this.getRepository(options)
      .createQueryBuilder('budget')
      .select('COALESCE(SUM(budget.limit_cents), 0)::bigint', 'totalCents')
      .innerJoin('budget.category', 'category', 'category.user_id = budget.user_id')
      .where('budget.user_id = :userId', { userId })
      .andWhere('budget.year_month = :yearMonth', { yearMonth })
      .andWhere('category.parent_id = :parentCategoryId', { parentCategoryId });

    if (excludeBudgetId) {
      queryBuilder.andWhere('budget.id <> :excludeBudgetId', { excludeBudgetId });
    }

    const raw = await queryBuilder.getRawOne<{ totalCents: string }>();

    return toSafeCents(raw?.totalCents ?? '0', 'sumChildrenLimitsByParentAndMonth');
  }

  async findParentLimitByChildCategoryAndMonth(
    userId: string,
    parentCategoryId: string,
    yearMonth: string,
    options?: IRepositoryOptions,
  ): Promise<number | null> {
    const parentBudget = await this.getRepository(options).findOne({
      where: {
        user_id: userId,
        category_id: parentCategoryId,
        year_month: yearMonth,
      },
    });

    if (!parentBudget) {
      return null;
    }

    return toSafeCents(parentBudget.limit_cents, 'BudgetOrmEntity.limit_cents');
  }

  async save(budget: Budget, options?: IRepositoryOptions): Promise<Budget> {
    const repository = this.getRepository(options);
    const payload = BudgetMapper.toOrm(budget);

    await repository.save(payload);

    const saved = await repository.findOne({
      where: {
        id: budget.id,
      },
    });

    if (!saved) {
      throw new Error('Budget not found after save');
    }

    return BudgetMapper.toDomain(saved);
  }

  async saveMany(budgets: Budget[], options?: IRepositoryOptions): Promise<Budget[]> {
    if (budgets.length === 0) {
      return [];
    }

    const repository = this.getRepository(options);
    const payloads = budgets.map(budget => BudgetMapper.toOrm(budget));

    await repository.save(payloads);

    const ids = budgets.map(budget => budget.id);
    const savedEntities = await repository.find({
      where: {
        id: In(ids),
      },
    });

    const savedById = new Map(savedEntities.map(entity => [entity.id, BudgetMapper.toDomain(entity)]));

    return ids.map(id => {
      const saved = savedById.get(id);
      if (!saved) {
        throw new Error('Budget not found after saveMany');
      }

      return saved;
    });
  }

  async delete(budgetId: string, userId: string, options?: IRepositoryOptions): Promise<void> {
    await this.getRepository(options).delete({
      id: budgetId,
      user_id: userId,
    });
  }

  private getRepository(options?: IRepositoryOptions): Repository<BudgetOrmEntity> {
    return options?.manager ? options.manager.getRepository(BudgetOrmEntity) : this.budgetRepository;
  }
}
