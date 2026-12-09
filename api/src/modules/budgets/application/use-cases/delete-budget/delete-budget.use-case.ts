import { BudgetNotFoundError } from '@/modules/budgets/application/errors';
import { DeleteBudgetUseCaseInput } from '@/modules/budgets/application/use-cases/delete-budget/delete-budget.dto';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class DeleteBudgetUseCase {
  constructor(
    private readonly budgetRepository: IBudgetRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async execute(input: DeleteBudgetUseCaseInput): Promise<void> {
    await this.dataSource.transaction(async manager => {
      const budget = await this.budgetRepository.findByIdAndUserIdForUpdate(input.budgetId, input.userId, {
        manager,
      });

      if (!budget) {
        throw new BudgetNotFoundError();
      }

      await this.budgetRepository.delete(budget.id, input.userId, { manager });
    });
  }
}
