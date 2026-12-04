/* eslint-disable @typescript-eslint/unbound-method */
import { ProvisionDefaultCategoriesUseCase } from '@/modules/categories/application/use-cases/provision-default-categories/provision-default-categories.use-case';
import { ONBOARDING_CATEGORY_TEMPLATES } from '@/modules/categories/domain/defaults/default-category.templates';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { QueryFailedError } from 'typeorm';

describe('ProvisionDefaultCategoriesUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';

  let useCase: ProvisionDefaultCategoriesUseCase;
  let categoryRepository: jest.Mocked<ICategoryRepository>;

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
      invalidateUserCache: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [ProvisionDefaultCategoriesUseCase, { provide: ICategoryRepository, useValue: categoryRepository }],
    }).compile();

    useCase = module.get(ProvisionDefaultCategoriesUseCase);
  });

  describe('execute', () => {
    it('provisions default root categories checking uniqueness at root scope (parentId = null)', async () => {
      const result = await useCase.execute({ userId });

      expect(result).toEqual({
        created: ONBOARDING_CATEGORY_TEMPLATES.length,
        skipped: 0,
      });
      expect(categoryRepository.existsActiveByNameAndScope).toHaveBeenCalledTimes(ONBOARDING_CATEGORY_TEMPLATES.length);
      for (const call of categoryRepository.existsActiveByNameAndScope.mock.calls) {
        expect(call[2]).toBeNull();
      }
      for (const call of categoryRepository.save.mock.calls) {
        expect(call[0].parentId).toBeNull();
      }
    });

    it('skips templates that already exist or collide on active unique index', async () => {
      const driverError = Object.assign(new Error('duplicate key value'), {
        code: '23505',
        constraint: 'UQ_categories_user_type_name_not_archived',
      });
      categoryRepository.existsActiveByNameAndScope.mockResolvedValueOnce(true);
      categoryRepository.save.mockRejectedValueOnce(new QueryFailedError('INSERT', [], driverError));

      const result = await useCase.execute({ userId });

      expect(result).toEqual({
        created: ONBOARDING_CATEGORY_TEMPLATES.length - 2,
        skipped: 2,
      });
    });
  });
});
