/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { RedisService } from '@/database/redis/redis.service';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { CachedCategoryRepository } from '@/modules/categories/infrastructure/persistence/cached-category.repository';
import { CategoryRepository } from '@/modules/categories/infrastructure/persistence/category.repository';
import { EntityManager } from 'typeorm';

describe('CachedCategoryRepository', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const rootIdA = '22222222-2222-4222-a222-222222222222';
  const rootIdB = '33333333-3333-4333-a333-333333333333';
  const childIdA = '44444444-4444-4444-a444-444444444444';
  const childIdB = '55555555-5555-4555-a555-555555555555';
  const manager = {} as EntityManager;

  let repository: CachedCategoryRepository;
  let baseRepository: jest.Mocked<CategoryRepository>;
  let cache: jest.Mocked<RedisService>;

  const buildCategory = (
    overrides: { id?: string; parentId?: string | null; name?: string; displayName?: string } = {},
  ) => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    return Category.reconstitute(
      {
        userId,
        parentId: overrides.parentId ?? null,
        name: overrides.name ?? 'outros',
        displayName: overrides.displayName ?? 'Outros',
        description: null,
        type: CategoryType.EXPENSE,
        colorToken: ColorToken.EMERALD,
        iconKey: IconKey.UTENSILS,
        isSystem: false,
        includeInReports: true,
        isArchived: false,
        archivedAt: null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      overrides.id ?? rootIdA,
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();

    baseRepository = {
      findByIdAndUserId: jest.fn(),
      findByIdAndUserIdForUpdate: jest.fn(),
      findByIdsAndUserIdForUpdate: jest.fn(),
      listByUserId: jest.fn().mockResolvedValue([]),
      listByUserIdAndType: jest.fn().mockResolvedValue([]),
      listManagementCategories: jest.fn(),
      listChildrenByParentId: jest.fn(),
      findSubcategoryIdsByParentId: jest.fn(),
      hasActiveChildren: jest.fn(),
      hasAnyChildren: jest.fn(),
      findActiveByNameAndScope: jest.fn(),
      findActiveSystemByType: jest.fn(),
      existsActiveByNameAndScope: jest.fn(),
      hasTransactions: jest.fn(),
      moveTransactionsToCategory: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
      invalidateUserCache: jest.fn(),
    } as unknown as jest.Mocked<CategoryRepository>;

    cache = {
      get: jest.fn(),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<RedisService>;

    repository = new CachedCategoryRepository(baseRepository, cache);
  });

  describe('v2 cache keys and hydration', () => {
    it('hydrates category with parentId from categories:v2:id key', async () => {
      cache.get.mockResolvedValue({
        id: childIdA,
        userId,
        parentId: rootIdA,
        name: 'delivery',
        displayName: 'Delivery',
        description: null,
        type: CategoryType.EXPENSE,
        colorToken: null,
        iconKey: null,
        isSystem: false,
        includeInReports: true,
        isArchived: false,
        archivedAt: null,
        sortOrder: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });

      const result = await repository.findByIdAndUserId(childIdA, userId);

      expect(cache.get).toHaveBeenCalledWith(`categories:v2:id:${childIdA}`);
      expect(cache.get).not.toHaveBeenCalledWith(CacheKeys.categories.legacy.byId(childIdA));
      expect(result?.parentId).toBe(rootIdA);
      expect(result?.isSubcategory).toBe(true);
      expect(baseRepository.findByIdAndUserId).not.toHaveBeenCalled();
    });

    it('reads and writes exclusively on categories:v2:* keys in findByIdAndUserId, listByUserId, and listByUserIdAndType', async () => {
      const category = buildCategory({ id: childIdA, parentId: rootIdA });
      cache.get.mockResolvedValue(null);
      baseRepository.findByIdAndUserId.mockResolvedValue(category);
      baseRepository.listByUserId.mockResolvedValue([category]);
      baseRepository.listByUserIdAndType.mockResolvedValue([category]);

      await repository.findByIdAndUserId(childIdA, userId);
      await repository.listByUserId(userId, false);
      await repository.listByUserIdAndType(userId, CategoryType.EXPENSE, false);

      expect(cache.get).toHaveBeenCalledWith(CacheKeys.categories.byId(childIdA));
      expect(cache.get).toHaveBeenCalledWith(CacheKeys.categories.listByUserId(userId, false));
      expect(cache.get).toHaveBeenCalledWith(
        CacheKeys.categories.listByUserIdAndType(userId, CategoryType.EXPENSE, false),
      );
      expect(cache.get).not.toHaveBeenCalledWith(CacheKeys.categories.legacy.byId(childIdA));
      expect(cache.get).not.toHaveBeenCalledWith(CacheKeys.categories.legacy.listByUserId(userId, false));
      expect(cache.get).not.toHaveBeenCalledWith(
        CacheKeys.categories.legacy.listByUserIdAndType(userId, CategoryType.EXPENSE, false),
      );

      for (const [writtenKey] of cache.set.mock.calls) {
        expect(writtenKey).toMatch(/^categories:v2:/);
      }
      expect(cache.set).not.toHaveBeenCalledWith(
        CacheKeys.categories.legacy.byId(childIdA),
        expect.anything(),
        expect.anything(),
      );
      expect(cache.set).not.toHaveBeenCalledWith(
        CacheKeys.categories.legacy.listByUserId(userId, false),
        expect.anything(),
        expect.anything(),
      );
      expect(cache.set).not.toHaveBeenCalledWith(
        CacheKeys.categories.legacy.listByUserIdAndType(userId, CategoryType.EXPENSE, false),
        expect.anything(),
        expect.anything(),
      );
    });
  });

  describe('existsActiveByNameAndScope', () => {
    it('distinguishes categories with the same name under different parents', async () => {
      const childUnderA = buildCategory({ id: childIdA, parentId: rootIdA, name: 'outros' });
      const childUnderB = buildCategory({ id: childIdB, parentId: rootIdB, name: 'outros' });
      cache.get.mockResolvedValue(null);
      baseRepository.listByUserIdAndType.mockResolvedValue([childUnderA, childUnderB]);

      const existsUnderA = await repository.existsActiveByNameAndScope(userId, CategoryType.EXPENSE, rootIdA, 'outros');
      const existsAtRoot = await repository.existsActiveByNameAndScope(userId, CategoryType.EXPENSE, null, 'outros');
      const existsUnderAExcludingSelf = await repository.existsActiveByNameAndScope(
        userId,
        CategoryType.EXPENSE,
        rootIdA,
        'outros',
        childIdA,
      );

      expect(existsUnderA).toBe(true);
      expect(existsAtRoot).toBe(false);
      expect(existsUnderAExcludingSelf).toBe(false);
    });

    it('delegates directly to baseRepository when options.manager is provided', async () => {
      baseRepository.existsActiveByNameAndScope.mockResolvedValue(true);

      const exists = await repository.existsActiveByNameAndScope(
        userId,
        CategoryType.EXPENSE,
        rootIdA,
        'outros',
        childIdA,
        { manager },
      );

      expect(exists).toBe(true);
      expect(baseRepository.existsActiveByNameAndScope).toHaveBeenCalledWith(
        userId,
        CategoryType.EXPENSE,
        rootIdA,
        'outros',
        childIdA,
        { manager },
      );
      expect(cache.get).not.toHaveBeenCalled();
    });
  });

  describe('transactional safety in save and delete', () => {
    it('does not write or delete in Redis when save is called inside a transaction', async () => {
      const category = buildCategory({ id: childIdA, parentId: rootIdA });
      baseRepository.save.mockResolvedValue(category);

      const saved = await repository.save(category, { manager });

      expect(saved).toBe(category);
      expect(baseRepository.save).toHaveBeenCalledWith(category, { manager });
      expect(cache.set).not.toHaveBeenCalled();
      expect(cache.del).not.toHaveBeenCalled();
    });

    it('invalidates user cache and updates byId key when save is called without a transaction', async () => {
      const category = buildCategory({ id: childIdA, parentId: rootIdA });
      baseRepository.save.mockResolvedValue(category);
      baseRepository.listByUserId.mockResolvedValue([category]);

      await repository.save(category);

      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.listByUserId(userId, false));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.byId(childIdA));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.listByUserId(userId, false));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.byId(childIdA));
      expect(cache.set).toHaveBeenCalledTimes(1);
      expect(cache.set).toHaveBeenCalledWith(
        CacheKeys.categories.byId(childIdA),
        expect.objectContaining({ parentId: rootIdA }),
        300000,
      );
      expect(cache.set).not.toHaveBeenCalledWith(
        CacheKeys.categories.legacy.byId(childIdA),
        expect.anything(),
        expect.anything(),
      );
    });

    it('does not touch Redis when delete is called inside a transaction', async () => {
      await repository.delete(childIdA, userId, { manager });

      expect(baseRepository.delete).toHaveBeenCalledWith(childIdA, userId, { manager });
      expect(cache.del).not.toHaveBeenCalled();
    });

    it('invalidates user cache including deleted category id when delete is called without a transaction', async () => {
      baseRepository.listByUserId.mockResolvedValue([]);

      await repository.delete(childIdA, userId);

      expect(baseRepository.delete).toHaveBeenCalledWith(childIdA, userId);
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.byId(childIdA));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.byId(childIdA));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.listByUserId(userId, false));
      expect(cache.set).not.toHaveBeenCalled();
    });
  });

  describe('invalidateUserCache', () => {
    it('deletes v2 and legacy list keys, type keys, active category ids and extraCategoryIds without writing legacy keys', async () => {
      const existing = buildCategory({ id: rootIdA });
      baseRepository.listByUserId.mockResolvedValue([existing]);

      await repository.invalidateUserCache(userId, [childIdA]);

      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.listByUserId(userId, false));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.listByUserId(userId, true));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.listByUserId(userId, false));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.listByUserId(userId, true));
      for (const type of Object.values(CategoryType)) {
        expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.listByUserIdAndType(userId, type, false));
        expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.listByUserIdAndType(userId, type, true));
        expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.listByUserIdAndType(userId, type, false));
        expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.listByUserIdAndType(userId, type, true));
      }
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.byId(rootIdA));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.byId(childIdA));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.byId(rootIdA));
      expect(cache.del).toHaveBeenCalledWith(CacheKeys.categories.legacy.byId(childIdA));
      expect(cache.set).not.toHaveBeenCalled();
    });
  });
});
