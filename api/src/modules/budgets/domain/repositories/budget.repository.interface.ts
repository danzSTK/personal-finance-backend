import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';

export abstract class IBudgetRepository {
  abstract findByIdAndUserId(budgetId: string, userId: string, options?: IRepositoryOptions): Promise<Budget | null>;

  abstract findByIdAndUserIdForUpdate(
    budgetId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<Budget | null>;

  abstract findByUserCategoryAndMonth(
    userId: string,
    categoryId: string,
    yearMonth: string,
    options?: IRepositoryOptions,
  ): Promise<Budget | null>;

  abstract listByUserAndMonth(userId: string, yearMonth: string, options?: IRepositoryOptions): Promise<Budget[]>;

  abstract sumChildrenLimitsByParentAndMonth(
    userId: string,
    parentCategoryId: string,
    yearMonth: string,
    excludeBudgetId?: string,
    options?: IRepositoryOptions,
  ): Promise<number>;

  abstract findParentLimitByChildCategoryAndMonth(
    userId: string,
    parentCategoryId: string,
    yearMonth: string,
    options?: IRepositoryOptions,
  ): Promise<number | null>;

  abstract save(budget: Budget, options?: IRepositoryOptions): Promise<Budget>;

  abstract saveMany(budgets: Budget[], options?: IRepositoryOptions): Promise<Budget[]>;

  abstract delete(budgetId: string, userId: string, options?: IRepositoryOptions): Promise<void>;
}
