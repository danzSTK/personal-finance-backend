import { CategoryType } from '@/common/models/enums';
import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import {
  CategoryTreeItem,
  ICategoryRepository,
  ListManagementCategoriesInput,
  ListManagementCategoriesOutput,
} from '@/modules/categories/domain/repositories/category.repository.interface';
import { CategoryMapper } from '@/modules/categories/infrastructure/mappers/category.mapper';
import { CategoryOrmEntity } from '@/modules/categories/infrastructure/persistence/model/category.entity';
import { TransactionOrmEntity } from '@/modules/transactions/infrastructure/persistence/transaction-orm.entity';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';

const TECHNICAL_CATEGORY_TYPES = [CategoryType.TRANSFER, CategoryType.ADJUSTMENT] as const;

function escapeLikePattern(value: string): string {
  return value.replace(/[!%_]/g, match => `!${match}`);
}

function matchesManagementSearch(category: Category, searchLower: string, normalizedSearch: string | null): boolean {
  if (category.displayName.toLowerCase().includes(searchLower)) {
    return true;
  }

  return Boolean(normalizedSearch && category.name.includes(normalizedSearch));
}

@Injectable()
export class CategoryRepository implements ICategoryRepository {
  constructor(
    @InjectRepository(CategoryOrmEntity)
    private readonly categoryRepository: Repository<CategoryOrmEntity>,
  ) {}

  async findByIdAndUserId(categoryId: string, userId: string, options?: IRepositoryOptions): Promise<Category | null> {
    const repository = this.getRepository(options);

    const category = await repository.findOne({
      where: {
        id: categoryId,
        user_id: userId,
      },
    });

    if (!category) {
      return null;
    }

    return CategoryMapper.toDomain(category);
  }

  async findByIdAndUserIdForUpdate(
    categoryId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<Category | null> {
    const repository = options.manager.getRepository(CategoryOrmEntity);

    const category = await repository.findOne({
      where: {
        id: categoryId,
        user_id: userId,
      },
      lock: {
        mode: 'pessimistic_write',
      },
    });

    if (!category) {
      return null;
    }

    return CategoryMapper.toDomain(category);
  }

  async findByIdsAndUserIdForUpdate(
    categoryIds: string[],
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<Category[]> {
    const sortedIds = [...new Set(categoryIds)].sort((a, b) => a.localeCompare(b));

    if (sortedIds.length === 0) {
      return [];
    }

    const entities = await options.manager
      .getRepository(CategoryOrmEntity)
      .createQueryBuilder('category')
      .where('category.id IN (:...ids)', { ids: sortedIds })
      .andWhere('category.user_id = :userId', { userId })
      .orderBy('category.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();

    return entities.map(entity => CategoryMapper.toDomain(entity));
  }

  async listByUserId(userId: string, includeArchived: boolean, options?: IRepositoryOptions): Promise<Category[]> {
    const repository = this.getRepository(options);

    const categories = await repository.find({
      where: includeArchived ? { user_id: userId } : { user_id: userId, is_archived: false },
      order: {
        sort_order: 'ASC',
        display_name: 'ASC',
        created_at: 'ASC',
      },
    });

    return categories.map(category => CategoryMapper.toDomain(category));
  }

  async listByUserIdAndType(
    userId: string,
    type: CategoryType,
    includeArchived: boolean,
    options?: IRepositoryOptions,
  ): Promise<Category[]> {
    const repository = this.getRepository(options);

    const categories = await repository.find({
      where: includeArchived ? { user_id: userId, type } : { user_id: userId, type, is_archived: false },
      order: {
        sort_order: 'ASC',
        display_name: 'ASC',
        created_at: 'ASC',
      },
    });

    return categories.map(category => CategoryMapper.toDomain(category));
  }

  async listManagementCategories(
    input: ListManagementCategoriesInput,
    options?: IRepositoryOptions,
  ): Promise<ListManagementCategoriesOutput> {
    const repository = this.getRepository(options);
    const offset = (input.page - 1) * input.limit;

    const rootQueryBuilder = repository
      .createQueryBuilder('root')
      .where('root.user_id = :userId', { userId: input.userId })
      .andWhere('root.parent_id IS NULL')
      .andWhere('root.is_system = false')
      .andWhere('root.type NOT IN (:...technicalTypes)', {
        technicalTypes: TECHNICAL_CATEGORY_TYPES,
      });

    if (!input.includeArchived) {
      rootQueryBuilder.andWhere('root.is_archived = false');
    }

    if (input.type) {
      rootQueryBuilder.andWhere('root.type = :type', { type: input.type });
    }

    if (input.search) {
      const escapedSearch = `%${escapeLikePattern(input.search)}%`;
      const escapedNormalizedSearch = input.normalizedSearch ? `%${escapeLikePattern(input.normalizedSearch)}%` : null;
      const rootSearchCondition = escapedNormalizedSearch
        ? `(root.display_name ILIKE :search ESCAPE '!' OR root.name LIKE :normalizedSearch ESCAPE '!')`
        : `root.display_name ILIKE :search ESCAPE '!'`;
      const childSearchCondition = escapedNormalizedSearch
        ? `(child.display_name ILIKE :search ESCAPE '!' OR child.name LIKE :normalizedSearch ESCAPE '!')`
        : `child.display_name ILIKE :search ESCAPE '!'`;
      const childArchivedClause = input.includeArchived ? '' : ' AND child.is_archived = false';
      const childExistsCondition = `EXISTS (SELECT 1 FROM categories child WHERE child.user_id = :userId AND child.parent_id = root.id AND child.is_system = false AND child.type NOT IN (:...technicalTypes)${childArchivedClause} AND ${childSearchCondition})`;

      rootQueryBuilder.andWhere(`(${rootSearchCondition} OR ${childExistsCondition})`, {
        search: escapedSearch,
        ...(escapedNormalizedSearch ? { normalizedSearch: escapedNormalizedSearch } : {}),
      });
    }

    const [rootEntities, total] = await rootQueryBuilder
      .orderBy('root.sort_order', 'ASC')
      .addOrderBy('root.display_name', 'ASC')
      .addOrderBy('root.created_at', 'ASC')
      .addOrderBy('root.id', 'ASC')
      .skip(offset)
      .take(input.limit)
      .getManyAndCount();

    if (rootEntities.length === 0) {
      return {
        items: [],
        total,
      };
    }

    const roots = rootEntities.map(entity => CategoryMapper.toDomain(entity));
    const rootIds = roots.map(root => root.id);

    const childrenQueryBuilder = repository
      .createQueryBuilder('child')
      .where('child.user_id = :userId', { userId: input.userId })
      .andWhere('child.parent_id IN (:...rootIds)', { rootIds })
      .andWhere('child.is_system = false')
      .andWhere('child.type NOT IN (:...technicalTypes)', {
        technicalTypes: TECHNICAL_CATEGORY_TYPES,
      });

    if (!input.includeArchived) {
      childrenQueryBuilder.andWhere('child.is_archived = false');
    }

    const childEntities = await childrenQueryBuilder
      .orderBy('child.sort_order', 'ASC')
      .addOrderBy('child.display_name', 'ASC')
      .addOrderBy('child.created_at', 'ASC')
      .addOrderBy('child.id', 'ASC')
      .getMany();

    const childrenByParentId = new Map<string, Category[]>();

    for (const entity of childEntities) {
      const child = CategoryMapper.toDomain(entity);

      if (!child.parentId) {
        continue;
      }

      const existing = childrenByParentId.get(child.parentId) ?? [];
      existing.push(child);
      childrenByParentId.set(child.parentId, existing);
    }

    const searchLower = input.search ? input.search.toLowerCase() : null;
    const normalizedSearch = input.normalizedSearch ?? null;

    const items: CategoryTreeItem[] = roots.map(root => {
      const visibleChildren = childrenByParentId.get(root.id) ?? [];

      if (!searchLower || matchesManagementSearch(root, searchLower, normalizedSearch)) {
        return {
          category: root,
          children: visibleChildren,
        };
      }

      return {
        category: root,
        children: visibleChildren.filter(child => matchesManagementSearch(child, searchLower, normalizedSearch)),
      };
    });

    return {
      items,
      total,
    };
  }

  async listChildrenByParentId(
    parentId: string,
    userId: string,
    includeArchived: boolean,
    options?: IRepositoryOptions,
  ): Promise<Category[]> {
    const repository = this.getRepository(options);

    const queryBuilder = repository
      .createQueryBuilder('category')
      .where('category.user_id = :userId', { userId })
      .andWhere('category.parent_id = :parentId', { parentId })
      .andWhere('category.is_system = false')
      .andWhere('category.type NOT IN (:...technicalTypes)', {
        technicalTypes: TECHNICAL_CATEGORY_TYPES,
      });

    if (!includeArchived) {
      queryBuilder.andWhere('category.is_archived = false');
    }

    const children = await queryBuilder
      .orderBy('category.sort_order', 'ASC')
      .addOrderBy('category.display_name', 'ASC')
      .addOrderBy('category.created_at', 'ASC')
      .addOrderBy('category.id', 'ASC')
      .getMany();

    return children.map(category => CategoryMapper.toDomain(category));
  }

  async findSubcategoryIdsByParentId(
    parentId: string,
    userId: string,
    options?: IRepositoryOptions,
  ): Promise<string[]> {
    const repository = this.getRepository(options);

    const rows = await repository
      .createQueryBuilder('category')
      .select('category.id', 'id')
      .where('category.user_id = :userId', { userId })
      .andWhere('category.parent_id = :parentId', { parentId })
      .getRawMany<{ id: string }>();

    return rows.map(row => row.id);
  }

  async hasActiveChildren(parentId: string, userId: string, options?: IRepositoryOptions): Promise<boolean> {
    const repository = this.getRepository(options);

    const count = await repository
      .createQueryBuilder('category')
      .where('category.user_id = :userId', { userId })
      .andWhere('category.parent_id = :parentId', { parentId })
      .andWhere('category.is_archived = false')
      .getCount();

    return count > 0;
  }

  async hasAnyChildren(parentId: string, userId: string, options?: IRepositoryOptions): Promise<boolean> {
    const repository = this.getRepository(options);

    const count = await repository
      .createQueryBuilder('category')
      .where('category.user_id = :userId', { userId })
      .andWhere('category.parent_id = :parentId', { parentId })
      .getCount();

    return count > 0;
  }

  async findActiveByNameAndScope(
    userId: string,
    type: CategoryType,
    parentId: string | null,
    name: string,
    options?: IRepositoryOptions,
  ): Promise<Category | null> {
    const repository = this.getRepository(options);
    const category = await this.createActiveNameScopeQueryBuilder(repository, userId, type, parentId, name).getOne();

    if (!category) {
      return null;
    }

    return CategoryMapper.toDomain(category);
  }

  async findActiveSystemByType(
    userId: string,
    type: CategoryType,
    options?: IRepositoryOptions,
  ): Promise<Category | null> {
    const repository = this.getRepository(options);

    const category = await repository.findOne({
      where: {
        user_id: userId,
        type,
        is_system: true,
        is_archived: false,
      },
      order: {
        sort_order: 'ASC',
        created_at: 'ASC',
      },
    });

    if (!category) {
      return null;
    }

    return CategoryMapper.toDomain(category);
  }

  async existsActiveByNameAndScope(
    userId: string,
    type: CategoryType,
    parentId: string | null,
    name: string,
    excludeCategoryId?: string,
    options?: IRepositoryOptions,
  ): Promise<boolean> {
    const repository = this.getRepository(options);
    const count = await this.createActiveNameScopeQueryBuilder(
      repository,
      userId,
      type,
      parentId,
      name,
      excludeCategoryId,
    ).getCount();

    return count > 0;
  }

  async hasTransactions(categoryId: string, userId: string, options?: IRepositoryOptions): Promise<boolean> {
    const repository = options?.manager
      ? options.manager.getRepository(TransactionOrmEntity)
      : this.categoryRepository.manager.getRepository(TransactionOrmEntity);

    const count = await repository
      .createQueryBuilder('transaction')
      .where('transaction.category_id = :categoryId', { categoryId })
      .andWhere('transaction.user_id = :userId', { userId })
      .getCount();

    return count > 0;
  }

  async moveTransactionsToCategory(
    sourceCategoryId: string,
    targetCategoryId: string,
    userId: string,
    options?: IRepositoryOptions,
  ): Promise<void> {
    const repository = options?.manager
      ? options.manager.getRepository(TransactionOrmEntity)
      : this.categoryRepository.manager.getRepository(TransactionOrmEntity);

    await repository
      .createQueryBuilder()
      .update(TransactionOrmEntity)
      .set({ category_id: targetCategoryId })
      .where('category_id = :sourceCategoryId', { sourceCategoryId })
      .andWhere('user_id = :userId', { userId })
      .execute();
  }

  async save(category: Category, options?: IRepositoryOptions): Promise<Category> {
    const repository = this.getRepository(options);
    const payload = CategoryMapper.toOrm(category);

    await repository.save(payload);

    const saved = await repository.findOne({
      where: {
        id: category.id,
      },
    });

    if (!saved) {
      throw new Error('Category not found after save');
    }

    return CategoryMapper.toDomain(saved);
  }

  async delete(categoryId: string, userId: string, options?: IRepositoryOptions): Promise<void> {
    const repository = this.getRepository(options);

    await repository.delete({
      id: categoryId,
      user_id: userId,
    });
  }

  invalidateUserCache(): Promise<void> {
    return Promise.resolve();
  }

  private getRepository(options?: IRepositoryOptions): Repository<CategoryOrmEntity> {
    return options?.manager ? options.manager.getRepository(CategoryOrmEntity) : this.categoryRepository;
  }

  private createActiveNameScopeQueryBuilder(
    repository: Repository<CategoryOrmEntity>,
    userId: string,
    type: CategoryType,
    parentId: string | null,
    name: string,
    excludeCategoryId?: string,
  ): SelectQueryBuilder<CategoryOrmEntity> {
    const queryBuilder = repository
      .createQueryBuilder('category')
      .where('category.user_id = :userId', { userId })
      .andWhere('category.type = :type', { type })
      .andWhere('category.name = :name', { name })
      .andWhere('category.is_archived = false');

    if (parentId === null) {
      queryBuilder.andWhere('category.parent_id IS NULL');
    } else {
      queryBuilder.andWhere('category.parent_id = :parentId', { parentId });
    }

    if (excludeCategoryId) {
      queryBuilder.andWhere('category.id <> :excludeCategoryId', { excludeCategoryId });
    }

    return queryBuilder;
  }
}
