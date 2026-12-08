import { BudgetsCoreModule } from '@/modules/budgets/budgets-core.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CategoryBudgetLockQueryPort, CategoryHierarchyQueryPort } from './application/ports';
import { ArchiveCategoryUseCase } from './application/use-cases/archive-category/archive-category.use-case';
import { CreateCategoryUseCase } from './application/use-cases/create-category/create-category.use-case';
import { DeleteCategoryWithMergeUseCase } from './application/use-cases/delete-category-with-merge/delete-category-with-merge.use-case';
import { DeleteCategoryUseCase } from './application/use-cases/delete-category/delete-category.use-case';
import { GetCategoryMetadataUseCase } from './application/use-cases/get-category-metadata/get-category-metadata.use-case';
import { GetCategoryUseCase } from './application/use-cases/get-category/get-category.use-case';
import { ListCategoriesUseCase } from './application/use-cases/list-categories/list-categories.use-case';
import { ProvisionDefaultCategoriesUseCase } from './application/use-cases/provision-default-categories/provision-default-categories.use-case';
import { UnarchiveCategoryUseCase } from './application/use-cases/unarchive-category/unarchive-category.use-case';
import { UpdateCategoryUseCase } from './application/use-cases/update-category/update-category.use-case';
import { ICategoryRepository } from './domain/repositories/category.repository.interface';
import { CategoryBudgetLockQueryAdapter } from './infrastructure/adapters/category-budget-lock-query.adapter';
import { CategoryHierarchyQueryAdapter } from './infrastructure/adapters/category-hierarchy-query.adapter';
import { CachedCategoryRepository } from './infrastructure/persistence/cached-category.repository';
import { CategoryRepository } from './infrastructure/persistence/category.repository';
import { CategoryOrmEntity } from './infrastructure/persistence/model/category.entity';

@Module({
  imports: [TypeOrmModule.forFeature([CategoryOrmEntity]), BudgetsCoreModule],
  providers: [
    { provide: ICategoryRepository, useClass: CachedCategoryRepository },
    { provide: CategoryBudgetLockQueryPort, useClass: CategoryBudgetLockQueryAdapter },
    { provide: CategoryHierarchyQueryPort, useClass: CategoryHierarchyQueryAdapter },
    CategoryRepository,
    CreateCategoryUseCase,
    ListCategoriesUseCase,
    GetCategoryUseCase,
    UpdateCategoryUseCase,
    ArchiveCategoryUseCase,
    UnarchiveCategoryUseCase,
    DeleteCategoryUseCase,
    DeleteCategoryWithMergeUseCase,
    GetCategoryMetadataUseCase,
    ProvisionDefaultCategoriesUseCase,
  ],
  exports: [
    ICategoryRepository,
    CategoryBudgetLockQueryPort,
    CategoryHierarchyQueryPort,
    CreateCategoryUseCase,
    ListCategoriesUseCase,
    GetCategoryUseCase,
    UpdateCategoryUseCase,
    ArchiveCategoryUseCase,
    UnarchiveCategoryUseCase,
    DeleteCategoryUseCase,
    DeleteCategoryWithMergeUseCase,
    GetCategoryMetadataUseCase,
    ProvisionDefaultCategoriesUseCase,
  ],
})
export class CategoriesCoreModule {}
