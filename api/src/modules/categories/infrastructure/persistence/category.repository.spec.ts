/* eslint-disable @typescript-eslint/unbound-method */
import { CategoryType, ColorToken, IconKey } from '@/common/models/enums';
import { CategoryRepository } from '@/modules/categories/infrastructure/persistence/category.repository';
import { CategoryOrmEntity } from '@/modules/categories/infrastructure/persistence/model/category.entity';
import { EntityManager, ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';

describe('CategoryRepository', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const rootIdA = '22222222-2222-4222-a222-222222222222';
  const rootIdB = '33333333-3333-4333-a333-333333333333';
  const childId1 = '44444444-4444-4444-a444-444444444444';
  const childId2 = '55555555-5555-4555-a555-555555555555';

  let repository: CategoryRepository;
  let ormRepo: jest.Mocked<Repository<CategoryOrmEntity>>;
  let manager: jest.Mocked<EntityManager>;

  const createOrmEntity = (overrides: Partial<CategoryOrmEntity> = {}): CategoryOrmEntity => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    return {
      id: rootIdA,
      user_id: userId,
      parent_id: null,
      name: 'alimentacao',
      display_name: 'Alimentação',
      description: null,
      type: CategoryType.EXPENSE,
      color_token: ColorToken.EMERALD,
      icon_key: IconKey.UTENSILS,
      is_system: false,
      include_in_reports: true,
      is_archived: false,
      archived_at: null,
      sort_order: 0,
      created_at: now,
      updated_at: now,
      ...overrides,
    } as CategoryOrmEntity;
  };

  const createMockQueryBuilder = <T extends ObjectLiteral>(
    overrides: Partial<Record<keyof SelectQueryBuilder<T>, jest.Mock>> = {},
  ): jest.Mocked<SelectQueryBuilder<T>> => {
    const qb = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      getMany: jest.fn().mockResolvedValue([]),
      getRawMany: jest.fn().mockResolvedValue([]),
      getOne: jest.fn().mockResolvedValue(null),
      getCount: jest.fn().mockResolvedValue(0),
      ...overrides,
    };

    return qb as unknown as jest.Mocked<SelectQueryBuilder<T>>;
  };

  beforeEach(() => {
    jest.clearAllMocks();

    ormRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
      createQueryBuilder: jest.fn(),
      manager: {
        getRepository: jest.fn(),
      },
    } as unknown as jest.Mocked<Repository<CategoryOrmEntity>>;

    manager = {
      getRepository: jest.fn().mockReturnValue(ormRepo),
    } as unknown as jest.Mocked<EntityManager>;

    repository = new CategoryRepository(ormRepo);
  });

  describe('findByIdAndUserIdForUpdate', () => {
    it('queries with pessimistic_write lock using transaction manager', async () => {
      const entity = createOrmEntity();
      ormRepo.findOne.mockResolvedValue(entity);

      const result = await repository.findByIdAndUserIdForUpdate(rootIdA, userId, { manager });

      expect(manager.getRepository).toHaveBeenCalledWith(CategoryOrmEntity);
      expect(ormRepo.findOne).toHaveBeenCalledWith({
        where: { id: rootIdA, user_id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      expect(result?.id).toBe(rootIdA);
    });

    it('returns null when category is not found', async () => {
      ormRepo.findOne.mockResolvedValue(null);

      const result = await repository.findByIdAndUserIdForUpdate(rootIdA, userId, { manager });

      expect(result).toBeNull();
    });
  });

  describe('findByIdsAndUserIdForUpdate', () => {
    it('returns empty array without querying when categoryIds is empty', async () => {
      const result = await repository.findByIdsAndUserIdForUpdate([], userId, { manager });

      expect(result).toEqual([]);
      expect(ormRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('deduplicates and sorts categoryIds ascending with pessimistic_write lock', async () => {
      const qb = createMockQueryBuilder<CategoryOrmEntity>({
        getMany: jest.fn().mockResolvedValue([createOrmEntity({ id: rootIdA }), createOrmEntity({ id: rootIdB })]),
      });
      ormRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await repository.findByIdsAndUserIdForUpdate([rootIdB, rootIdA, rootIdB], userId, { manager });

      expect(qb.where).toHaveBeenCalledWith('category.id IN (:...ids)', { ids: [rootIdA, rootIdB] });
      expect(qb.andWhere).toHaveBeenCalledWith('category.user_id = :userId', { userId });
      expect(qb.orderBy).toHaveBeenCalledWith('category.id', 'ASC');
      expect(qb.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(result).toHaveLength(2);
    });
  });

  describe('listManagementCategories', () => {
    it('executes 2 queries (paginated roots + visible children) and groups them', async () => {
      const rootA = createOrmEntity({ id: rootIdA, display_name: 'Alimentação', name: 'alimentacao' });
      const childA1 = createOrmEntity({
        id: childId1,
        parent_id: rootIdA,
        display_name: 'Delivery',
        name: 'delivery',
        sort_order: 1,
      });
      const childA2 = createOrmEntity({
        id: childId2,
        parent_id: rootIdA,
        display_name: 'Mercado',
        name: 'mercado',
        sort_order: 2,
      });

      const rootQb = createMockQueryBuilder<CategoryOrmEntity>({
        getManyAndCount: jest.fn().mockResolvedValue([[rootA], 1]),
      });
      const childQb = createMockQueryBuilder<CategoryOrmEntity>({
        getMany: jest.fn().mockResolvedValue([childA1, childA2]),
      });

      ormRepo.createQueryBuilder.mockReturnValueOnce(rootQb).mockReturnValueOnce(childQb);

      const result = await repository.listManagementCategories({
        userId,
        includeArchived: false,
        page: 1,
        limit: 20,
      });

      expect(rootQb.andWhere).toHaveBeenCalledWith('root.parent_id IS NULL');
      expect(rootQb.andWhere).toHaveBeenCalledWith('root.is_archived = false');
      expect(childQb.andWhere).toHaveBeenCalledWith('child.parent_id IN (:...rootIds)', { rootIds: [rootIdA] });
      expect(childQb.andWhere).toHaveBeenCalledWith('child.is_archived = false');
      expect(result.total).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].category.id).toBe(rootIdA);
      expect(result.items[0].children.map(c => c.id)).toEqual([childId1, childId2]);
    });

    it('returns empty items without querying children when no roots match', async () => {
      const rootQb = createMockQueryBuilder<CategoryOrmEntity>({
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(rootQb);

      const result = await repository.listManagementCategories({
        userId,
        includeArchived: false,
        page: 1,
        limit: 20,
      });

      expect(ormRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ items: [], total: 0 });
    });

    it('returns all visible children when search matches the root category', async () => {
      const rootA = createOrmEntity({ id: rootIdA, display_name: 'Alimentação', name: 'alimentacao' });
      const childA1 = createOrmEntity({
        id: childId1,
        parent_id: rootIdA,
        display_name: 'Delivery',
        name: 'delivery',
      });
      const childA2 = createOrmEntity({
        id: childId2,
        parent_id: rootIdA,
        display_name: 'Mercado',
        name: 'mercado',
      });

      const rootQb = createMockQueryBuilder<CategoryOrmEntity>({
        getManyAndCount: jest.fn().mockResolvedValue([[rootA], 1]),
      });
      const childQb = createMockQueryBuilder<CategoryOrmEntity>({
        getMany: jest.fn().mockResolvedValue([childA1, childA2]),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(rootQb).mockReturnValueOnce(childQb);

      const result = await repository.listManagementCategories({
        userId,
        includeArchived: false,
        search: 'Aliment',
        normalizedSearch: 'aliment',
        page: 1,
        limit: 20,
      });

      expect(result.items[0].children.map(c => c.id)).toEqual([childId1, childId2]);
    });

    it('returns only matching children when search does not match the root category', async () => {
      const rootA = createOrmEntity({ id: rootIdA, display_name: 'Alimentação', name: 'alimentacao' });
      const childA1 = createOrmEntity({
        id: childId1,
        parent_id: rootIdA,
        display_name: 'Delivery',
        name: 'delivery',
      });
      const childA2 = createOrmEntity({
        id: childId2,
        parent_id: rootIdA,
        display_name: 'Mercado',
        name: 'mercado',
      });

      const rootQb = createMockQueryBuilder<CategoryOrmEntity>({
        getManyAndCount: jest.fn().mockResolvedValue([[rootA], 1]),
      });
      const childQb = createMockQueryBuilder<CategoryOrmEntity>({
        getMany: jest.fn().mockResolvedValue([childA1, childA2]),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(rootQb).mockReturnValueOnce(childQb);

      const result = await repository.listManagementCategories({
        userId,
        includeArchived: false,
        search: 'deliv',
        normalizedSearch: 'deliv',
        page: 1,
        limit: 20,
      });

      expect(result.items[0].category.id).toBe(rootIdA);
      expect(result.items[0].children.map(c => c.id)).toEqual([childId1]);
    });

    it('escapes LIKE wildcards in search and includes EXISTS child condition', async () => {
      const rootQb = createMockQueryBuilder<CategoryOrmEntity>({
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(rootQb);

      await repository.listManagementCategories({
        userId,
        includeArchived: true,
        type: CategoryType.EXPENSE,
        search: '100%_test!',
        normalizedSearch: null,
        page: 2,
        limit: 10,
      });

      const searchCall = rootQb.andWhere.mock.calls.find(
        call => typeof call[0] === 'string' && call[0].includes('EXISTS'),
      );
      expect(searchCall).toBeDefined();
      expect(searchCall?.[0]).not.toContain('child.is_archived = false');
      expect(searchCall?.[1]).toEqual({ search: '%100\\%\\_test!%' });
      expect(rootQb.skip).toHaveBeenCalledWith(10);
      expect(rootQb.take).toHaveBeenCalledWith(10);
    });
  });

  describe('existsActiveByNameAndScope', () => {
    it('uses IS NULL when parentId is null', async () => {
      const qb = createMockQueryBuilder<CategoryOrmEntity>({
        getCount: jest.fn().mockResolvedValue(1),
      });
      ormRepo.createQueryBuilder.mockReturnValue(qb);

      const exists = await repository.existsActiveByNameAndScope(userId, CategoryType.EXPENSE, null, 'alimentacao');

      expect(exists).toBe(true);
      expect(qb.andWhere).toHaveBeenCalledWith('category.parent_id IS NULL');
    });

    it('uses parent_id = :parentId when parentId is a UUID and excludes excludeCategoryId', async () => {
      const qb = createMockQueryBuilder<CategoryOrmEntity>({
        getCount: jest.fn().mockResolvedValue(0),
      });
      ormRepo.createQueryBuilder.mockReturnValue(qb);

      const exists = await repository.existsActiveByNameAndScope(
        userId,
        CategoryType.EXPENSE,
        rootIdA,
        'outros',
        childId1,
      );

      expect(exists).toBe(false);
      expect(qb.andWhere).toHaveBeenCalledWith('category.parent_id = :parentId', { parentId: rootIdA });
      expect(qb.andWhere).toHaveBeenCalledWith('category.id <> :excludeCategoryId', {
        excludeCategoryId: childId1,
      });
    });
  });

  describe('findSubcategoryIdsByParentId', () => {
    it('selects all subcategory ids (active and archived) for userId and parentId', async () => {
      const qb = createMockQueryBuilder<CategoryOrmEntity>({
        getRawMany: jest.fn().mockResolvedValue([{ id: childId1 }, { id: childId2 }]),
      });
      ormRepo.createQueryBuilder.mockReturnValue(qb);

      const ids = await repository.findSubcategoryIdsByParentId(rootIdA, userId);

      expect(qb.select).toHaveBeenCalledWith('category.id', 'id');
      expect(qb.where).toHaveBeenCalledWith('category.user_id = :userId', { userId });
      expect(qb.andWhere).toHaveBeenCalledWith('category.parent_id = :parentId', { parentId: rootIdA });
      expect(qb.andWhere).not.toHaveBeenCalledWith('category.is_archived = false');
      expect(ids).toEqual([childId1, childId2]);
    });
  });

  describe('hasActiveChildren / hasAnyChildren', () => {
    it('hasActiveChildren filters by is_archived = false', async () => {
      const qb = createMockQueryBuilder<CategoryOrmEntity>({
        getCount: jest.fn().mockResolvedValue(1),
      });
      ormRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await repository.hasActiveChildren(rootIdA, userId);

      expect(result).toBe(true);
      expect(qb.andWhere).toHaveBeenCalledWith('category.is_archived = false');
    });

    it('hasAnyChildren checks all children regardless of archive state', async () => {
      const qb = createMockQueryBuilder<CategoryOrmEntity>({
        getCount: jest.fn().mockResolvedValue(0),
      });
      ormRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await repository.hasAnyChildren(rootIdA, userId);

      expect(result).toBe(false);
      expect(qb.andWhere).not.toHaveBeenCalledWith('category.is_archived = false');
    });
  });
});
