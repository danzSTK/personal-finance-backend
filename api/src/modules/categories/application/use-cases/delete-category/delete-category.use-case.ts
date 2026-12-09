import { BudgetCategoryLifecyclePort } from '@/modules/budgets/application/ports';
import {
  CategoryHasBudgetsError,
  CategoryHasSubcategoriesError,
  CategoryHasTransactionsError,
  CategoryNotFoundError,
  CategoryNotManageableApplicationError,
} from '@/modules/categories/application/errors';
import { DeleteCategoryUseCaseInput } from '@/modules/categories/application/use-cases/delete-category/delete-category.dto';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class DeleteCategoryUseCase {
  constructor(
    private readonly categoryRepository: ICategoryRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly budgetCategoryLifecyclePort: BudgetCategoryLifecyclePort,
  ) {}

  async execute(data: DeleteCategoryUseCaseInput): Promise<void> {
    await this.dataSource.transaction(async manager => {
      const category = await this.categoryRepository.findByIdAndUserIdForUpdate(data.categoryId, data.userId, {
        manager,
      });

      if (!category) {
        throw new CategoryNotFoundError();
      }

      if (!category.canBeManagedByUser) {
        throw new CategoryNotManageableApplicationError('System or technical categories cannot be deleted.');
      }

      if (
        category.isRoot &&
        (await this.categoryRepository.hasAnyChildren(category.id, category.userId, { manager }))
      ) {
        throw new CategoryHasSubcategoriesError();
      }

      const hasTransactions = await this.categoryRepository.hasTransactions(category.id, category.userId, { manager });

      if (hasTransactions) {
        throw new CategoryHasTransactionsError();
      }

      const budgetsCount = await this.budgetCategoryLifecyclePort.countByCategoryId(category.id, category.userId, {
        manager,
      });

      if (budgetsCount > 0) {
        throw new CategoryHasBudgetsError(budgetsCount);
      }

      await this.categoryRepository.delete(category.id, category.userId, { manager });
    });

    await this.categoryRepository.invalidateUserCache(data.userId, [data.categoryId]);
  }
}
