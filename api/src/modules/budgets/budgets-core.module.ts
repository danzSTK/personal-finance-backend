import { BudgetCategoryLifecyclePort } from '@/modules/budgets/application/ports';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { BudgetCategoryLifecycleAdapter } from '@/modules/budgets/infrastructure/adapters/budget-category-lifecycle.adapter';
import { BudgetRepository } from '@/modules/budgets/infrastructure/persistence/budget.repository';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [TypeOrmModule.forFeature([BudgetOrmEntity])],
  providers: [
    { provide: IBudgetRepository, useClass: BudgetRepository },
    { provide: BudgetCategoryLifecyclePort, useClass: BudgetCategoryLifecycleAdapter },
  ],
  exports: [IBudgetRepository, BudgetCategoryLifecyclePort],
})
export class BudgetsCoreModule {}
