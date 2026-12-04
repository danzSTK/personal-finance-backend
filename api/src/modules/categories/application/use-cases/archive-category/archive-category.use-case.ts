import {
  CategoryHasActiveSubcategoriesError,
  CategoryNotFoundError,
  CategoryNotManageableApplicationError,
} from '@/modules/categories/application/errors';
import { ArchiveCategoryUseCaseInput } from '@/modules/categories/application/use-cases/archive-category/archive-category.dto';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class ArchiveCategoryUseCase {
  constructor(
    private readonly categoryRepository: ICategoryRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async execute(data: ArchiveCategoryUseCaseInput): Promise<void> {
    await this.dataSource.transaction(async manager => {
      const category = await this.categoryRepository.findByIdAndUserIdForUpdate(data.categoryId, data.userId, {
        manager,
      });

      if (!category) {
        throw new CategoryNotFoundError();
      }

      if (!category.canBeManagedByUser) {
        throw new CategoryNotManageableApplicationError('System or technical categories cannot be archived.');
      }

      if (!category.isArchived && category.isRoot) {
        const hasActiveChildren = await this.categoryRepository.hasActiveChildren(category.id, category.userId, {
          manager,
        });

        if (hasActiveChildren) {
          throw new CategoryHasActiveSubcategoriesError();
        }
      }

      category.archive();

      await this.categoryRepository.save(category, { manager });
    });

    await this.categoryRepository.invalidateUserCache(data.userId);
  }
}
