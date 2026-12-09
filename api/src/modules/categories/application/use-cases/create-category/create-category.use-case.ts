import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { getPostgresConstraintName, isPostgresUniqueViolation } from '@/common/utils/database-errors';
import {
  CategoryHierarchyDepthExceededError,
  CategoryNameAlreadyExistsError,
  CategoryParentArchivedError,
  CategoryParentNotFoundError,
  CategoryParentTypeMismatchError,
} from '@/modules/categories/application/errors';
import {
  CreateCategoryUseCaseInput,
  CreateCategoryUseCaseOutput,
} from '@/modules/categories/application/use-cases/create-category/create-category.dto';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { InvalidCategoryError } from '@/modules/categories/domain/errors';
import { CategoryFactory } from '@/modules/categories/domain/factories/category.factory';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const UNIQUE_ACTIVE_CATEGORY_NAME_CONSTRAINT = 'UQ_categories_user_type_name_not_archived';

@Injectable()
export class CreateCategoryUseCase {
  constructor(
    private readonly categoryRepository: ICategoryRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async execute(data: CreateCategoryUseCaseInput): Promise<CreateCategoryUseCaseOutput> {
    if (data.parentId != null) {
      const parentId = data.parentId;
      const saved = await this.dataSource.transaction(async manager => {
        const parent = await this.categoryRepository.findByIdAndUserIdForUpdate(parentId, data.userId, { manager });

        if (!parent || !parent.canBeManagedByUser) {
          throw new CategoryParentNotFoundError();
        }

        if (parent.isArchived) {
          throw new CategoryParentArchivedError();
        }

        if (parent.isSubcategory) {
          throw new CategoryHierarchyDepthExceededError('Subcategories cannot have child categories.');
        }

        if (data.type !== undefined && data.type !== parent.type) {
          throw new CategoryParentTypeMismatchError();
        }

        const resolvedType = parent.type;
        const resolvedIncludeInReports = data.includeInReports ?? parent.includeInReports;

        const category = CategoryFactory.createManualCategory({
          ...data,
          type: resolvedType,
          parentId: parent.id,
          includeInReports: resolvedIncludeInReports,
        });

        const alreadyExists = await this.categoryRepository.existsActiveByNameAndScope(
          category.userId,
          category.type,
          category.parentId,
          category.name,
          undefined,
          { manager },
        );

        if (alreadyExists) {
          throw new CategoryNameAlreadyExistsError();
        }

        return this.saveWithUniqueCheck(category, { manager });
      });

      await this.categoryRepository.invalidateUserCache(data.userId);

      return saved;
    }

    if (!data.type) {
      throw new InvalidCategoryError('Category type is required for root categories.');
    }

    const category = CategoryFactory.createManualCategory({
      ...data,
      type: data.type,
      parentId: null,
    });

    const alreadyExists = await this.categoryRepository.existsActiveByNameAndScope(
      category.userId,
      category.type,
      null,
      category.name,
    );

    if (alreadyExists) {
      throw new CategoryNameAlreadyExistsError();
    }

    return this.saveWithUniqueCheck(category);
  }

  private async saveWithUniqueCheck(category: Category, options?: IRepositoryOptions): Promise<Category> {
    try {
      return await this.categoryRepository.save(category, options);
    } catch (error) {
      if (
        isPostgresUniqueViolation(error) &&
        getPostgresConstraintName(error) === UNIQUE_ACTIVE_CATEGORY_NAME_CONSTRAINT
      ) {
        throw new CategoryNameAlreadyExistsError();
      }

      throw error;
    }
  }
}
