/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import {
  CategoryHierarchyDepthExceededError,
  CategoryNameAlreadyExistsError,
  CategoryParentArchivedError,
  CategoryParentNotFoundError,
  CategoryParentTypeMismatchError,
} from '@/modules/categories/application/errors';
import { CreateCategoryUseCase } from '@/modules/categories/application/use-cases/create-category/create-category.use-case';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { InvalidCategoryError } from '@/modules/categories/domain/errors';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm';

describe('CreateCategoryUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const parentId = '22222222-2222-4222-a222-222222222222';
  const manager = {} as EntityManager;

  let useCase: CreateCategoryUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;
  let dataSource: DataSource;

  const buildCategory = (
    overrides: {
      id?: string;
      parentId?: string | null;
      type?: CategoryType;
      isSystem?: boolean;
      isArchived?: boolean;
      includeInReports?: boolean;
    } = {},
  ) => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId: overrides.parentId ?? null,
        name: 'alimentacao',
        displayName: 'Alimentação',
        description: null,
        type: overrides.type ?? CategoryType.EXPENSE,
        colorToken: ColorToken.EMERALD,
        iconKey: IconKey.UTENSILS,
        isSystem: overrides.isSystem ?? false,
        includeInReports: overrides.includeInReports ?? true,
        isArchived: overrides.isArchived ?? false,
        archivedAt: overrides.isArchived ? now : null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      overrides.id ?? parentId,
    );
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    categoryRepository = {
      findByIdAndUserId: jest.fn(),
      findByIdAndUserIdForUpdate: jest.fn(),
      findByIdsAndUserIdForUpdate: jest.fn(),
      listByUserId: jest.fn(),
      listByUserIdAndType: jest.fn(),
      listManagementCategories: jest.fn(),
      listChildrenByParentId: jest.fn(),
      findSubcategoryIdsByParentId: jest.fn(),
      hasActiveChildren: jest.fn(),
      hasAnyChildren: jest.fn(),
      findActiveByNameAndScope: jest.fn(),
      findActiveSystemByType: jest.fn(),
      existsActiveByNameAndScope: jest.fn().mockResolvedValue(false),
      hasTransactions: jest.fn(),
      moveTransactionsToCategory: jest.fn(),
      save: jest.fn((category: Category) => Promise.resolve(category)),
      delete: jest.fn(),
      invalidateUserCache: jest.fn().mockResolvedValue(undefined),
    };

    const transaction = jest.fn(
      async <T>(callback: (transactionManager: EntityManager) => Promise<T>): Promise<T> => callback(manager),
    );
    dataSource = { transaction } as unknown as DataSource;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreateCategoryUseCase,
        { provide: ICategoryRepository, useValue: categoryRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();

    useCase = module.get(CreateCategoryUseCase);
  });

  describe('root categories', () => {
    it('creates a root category when parentId is omitted and type is provided', async () => {
      const result = await useCase.execute({
        userId,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
      });

      expect(result).toBeInstanceOf(Category);
      expect(result.parentId).toBeNull();
      expect(result.type).toBe(CategoryType.EXPENSE);
      expect(categoryRepository.existsActiveByNameAndScope).toHaveBeenCalledWith(
        userId,
        CategoryType.EXPENSE,
        null,
        'alimentacao',
      );
      expect(categoryRepository.save).toHaveBeenCalledWith(expect.any(Category), undefined);
    });

    it('throws InvalidCategoryError when type is omitted for root category', async () => {
      await expect(
        useCase.execute({
          userId,
          displayName: 'Alimentação',
        }),
      ).rejects.toThrow(InvalidCategoryError);
    });

    it('translates postgres unique violation 23505 on active name constraint', async () => {
      const driverError = Object.assign(new Error('duplicate key value'), {
        code: '23505',
        constraint: 'UQ_categories_user_type_name_not_archived',
      });
      categoryRepository.save.mockRejectedValue(new QueryFailedError('INSERT', [], driverError));

      await expect(
        useCase.execute({
          userId,
          displayName: 'Alimentação',
          type: CategoryType.EXPENSE,
        }),
      ).rejects.toThrow(CategoryNameAlreadyExistsError);
    });
  });

  describe('subcategories', () => {
    it('inherits parent type and includeInReports, keeps colorToken and iconKey null, and invalidates cache post-commit', async () => {
      const parent = buildCategory({ type: CategoryType.INCOME, includeInReports: false });
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(parent);

      const result = await useCase.execute({
        userId,
        parentId,
        displayName: 'Freela',
      });

      expect(categoryRepository.findByIdAndUserIdForUpdate).toHaveBeenCalledWith(parentId, userId, { manager });
      expect(result.parentId).toBe(parentId);
      expect(result.type).toBe(CategoryType.INCOME);
      expect(result.includeInReports).toBe(false);
      expect(result.colorToken).toBeNull();
      expect(result.iconKey).toBeNull();
      expect(categoryRepository.existsActiveByNameAndScope).toHaveBeenCalledWith(
        userId,
        CategoryType.INCOME,
        parentId,
        'freela',
        undefined,
        { manager },
      );
      expect(categoryRepository.save).toHaveBeenCalledWith(expect.any(Category), { manager });
      expect(categoryRepository.invalidateUserCache).toHaveBeenCalledWith(userId);
    });

    it('throws CategoryParentNotFoundError when parent does not exist or is system/technical', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValueOnce(null);

      await expect(useCase.execute({ userId, parentId, displayName: 'Delivery' })).rejects.toThrow(
        CategoryParentNotFoundError,
      );

      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValueOnce(buildCategory({ isSystem: true }));

      await expect(useCase.execute({ userId, parentId, displayName: 'Delivery' })).rejects.toThrow(
        CategoryParentNotFoundError,
      );
      expect(categoryRepository.invalidateUserCache).not.toHaveBeenCalled();
    });

    it('throws CategoryParentArchivedError when parent is archived', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(buildCategory({ isArchived: true }));

      await expect(useCase.execute({ userId, parentId, displayName: 'Delivery' })).rejects.toThrow(
        CategoryParentArchivedError,
      );
    });

    it('throws CategoryHierarchyDepthExceededError when parent is already a subcategory', async () => {
      const anotherParentId = '33333333-3333-4333-a333-333333333333';
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(buildCategory({ parentId: anotherParentId }));

      await expect(useCase.execute({ userId, parentId, displayName: 'Delivery' })).rejects.toThrow(
        CategoryHierarchyDepthExceededError,
      );
    });

    it('throws CategoryParentTypeMismatchError when explicit type differs from parent type', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(buildCategory({ type: CategoryType.EXPENSE }));

      await expect(
        useCase.execute({ userId, parentId, displayName: 'Delivery', type: CategoryType.INCOME }),
      ).rejects.toThrow(CategoryParentTypeMismatchError);
    });

    it('throws CategoryNameAlreadyExistsError when sibling already has the same canonical name', async () => {
      categoryRepository.findByIdAndUserIdForUpdate.mockResolvedValue(buildCategory());
      categoryRepository.existsActiveByNameAndScope.mockResolvedValue(true);

      await expect(useCase.execute({ userId, parentId, displayName: 'Delivery' })).rejects.toThrow(
        CategoryNameAlreadyExistsError,
      );
      expect(categoryRepository.invalidateUserCache).not.toHaveBeenCalled();
    });
  });
});
