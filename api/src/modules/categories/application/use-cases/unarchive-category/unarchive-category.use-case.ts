import { getPostgresConstraintName, isPostgresUniqueViolation } from '@/common/utils/database-errors';
import {
  CategoryNameAlreadyExistsError,
  CategoryNotFoundError,
  CategoryNotManageableApplicationError,
  CategoryParentArchivedError,
  CategoryParentNotFoundError,
} from '@/modules/categories/application/errors';
import { UnarchiveCategoryUseCaseInput } from '@/modules/categories/application/use-cases/unarchive-category/unarchive-category.dto';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const UNIQUE_ACTIVE_CATEGORY_NAME_CONSTRAINT = 'UQ_categories_user_type_name_not_archived';

@Injectable()
export class UnarchiveCategoryUseCase {
  constructor(
    private readonly categoryRepository: ICategoryRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async execute(data: UnarchiveCategoryUseCaseInput): Promise<void> {
    await this.dataSource.transaction(async manager => {
      const initial = await this.categoryRepository.findByIdAndUserId(data.categoryId, data.userId, { manager });

      if (!initial) {
        throw new CategoryNotFoundError();
      }

      let category: Category | null = null;
      let parent: Category | null = null;

      if (initial.parentId !== null) {
        const locked = await this.categoryRepository.findByIdsAndUserIdForUpdate(
          [initial.id, initial.parentId],
          data.userId,
          { manager },
        );
        category = locked.find(item => item.id === initial.id) ?? null;
        parent = locked.find(item => item.id === initial.parentId) ?? null;
      } else {
        category = await this.categoryRepository.findByIdAndUserIdForUpdate(initial.id, data.userId, { manager });
      }

      if (!category) {
        throw new CategoryNotFoundError();
      }

      if (!category.canBeManagedByUser) {
        throw new CategoryNotManageableApplicationError('System or technical categories cannot be unarchived.');
      }

      if (category.parentId !== null && category.parentId !== initial.parentId) {
        parent = await this.categoryRepository.findByIdAndUserIdForUpdate(category.parentId, data.userId, { manager });
      }

      if (category.isArchived) {
        if (category.parentId !== null) {
          if (!parent || !parent.canBeManagedByUser) {
            throw new CategoryParentNotFoundError();
          }

          if (parent.isArchived) {
            throw new CategoryParentArchivedError(
              'Cannot unarchive a subcategory while its parent category is archived.',
            );
          }
        }

        const alreadyExists = await this.categoryRepository.existsActiveByNameAndScope(
          category.userId,
          category.type,
          category.parentId,
          category.name,
          category.id,
          { manager },
        );

        if (alreadyExists) {
          throw new CategoryNameAlreadyExistsError();
        }
      }

      category.unarchive();

      try {
        await this.categoryRepository.save(category, { manager });
      } catch (error) {
        if (
          isPostgresUniqueViolation(error) &&
          getPostgresConstraintName(error) === UNIQUE_ACTIVE_CATEGORY_NAME_CONSTRAINT
        ) {
          throw new CategoryNameAlreadyExistsError();
        }

        throw error;
      }
    });

    await this.categoryRepository.invalidateUserCache(data.userId);
  }
}
