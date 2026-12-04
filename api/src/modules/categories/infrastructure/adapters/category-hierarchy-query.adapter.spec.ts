import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { CategoryHierarchyQueryAdapter } from '@/modules/categories/infrastructure/adapters/category-hierarchy-query.adapter';

describe('CategoryHierarchyQueryAdapter', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const parentId = '22222222-2222-4222-a222-222222222222';
  const childIdA = '33333333-3333-4333-a333-333333333333';
  const childIdB = '44444444-4444-4444-a444-444444444444';

  let adapter: CategoryHierarchyQueryAdapter;
  let categoryRepository: jest.Mocked<Pick<ICategoryRepository, 'findSubcategoryIdsByParentId'>>;

  beforeEach(() => {
    jest.clearAllMocks();

    categoryRepository = {
      findSubcategoryIdsByParentId: jest.fn(),
    };

    adapter = new CategoryHierarchyQueryAdapter(categoryRepository as unknown as ICategoryRepository);
  });

  describe('findSubcategoryIdsByParentId', () => {
    it('delegates to ICategoryRepository.findSubcategoryIdsByParentId and returns child ids', async () => {
      categoryRepository.findSubcategoryIdsByParentId.mockResolvedValue([childIdA, childIdB]);

      const result = await adapter.findSubcategoryIdsByParentId(parentId, userId);

      expect(categoryRepository.findSubcategoryIdsByParentId).toHaveBeenCalledWith(parentId, userId);
      expect(result).toEqual([childIdA, childIdB]);
    });
  });
});
