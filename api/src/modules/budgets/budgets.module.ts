import { CopyBudgetsUseCase } from '@/modules/budgets/application/use-cases/copy-budgets/copy-budgets.use-case';
import { CreateBudgetUseCase } from '@/modules/budgets/application/use-cases/create-budget/create-budget.use-case';
import { DeleteBudgetUseCase } from '@/modules/budgets/application/use-cases/delete-budget/delete-budget.use-case';
import { GetBudgetsOverviewUseCase } from '@/modules/budgets/application/use-cases/get-budgets-overview/get-budgets-overview.use-case';
import { UpdateBudgetUseCase } from '@/modules/budgets/application/use-cases/update-budget/update-budget.use-case';
import { BudgetsCoreModule } from '@/modules/budgets/budgets-core.module';
import { IBudgetOverviewQueryRepository } from '@/modules/budgets/domain/repositories';
import { BudgetOverviewQueryRepository } from '@/modules/budgets/infrastructure/persistence/budget-overview-query.repository';
import { BudgetsController } from '@/modules/budgets/presentation/http/budgets.controller';
import { CategoriesCoreModule } from '@/modules/categories/categories-core.module';
import { Module } from '@nestjs/common';

@Module({
  imports: [BudgetsCoreModule, CategoriesCoreModule],
  controllers: [BudgetsController],
  providers: [
    { provide: IBudgetOverviewQueryRepository, useClass: BudgetOverviewQueryRepository },
    CreateBudgetUseCase,
    UpdateBudgetUseCase,
    DeleteBudgetUseCase,
    CopyBudgetsUseCase,
    GetBudgetsOverviewUseCase,
  ],
  exports: [
    BudgetsCoreModule,
    CreateBudgetUseCase,
    UpdateBudgetUseCase,
    DeleteBudgetUseCase,
    CopyBudgetsUseCase,
    GetBudgetsOverviewUseCase,
  ],
})
export class BudgetsModule {}
