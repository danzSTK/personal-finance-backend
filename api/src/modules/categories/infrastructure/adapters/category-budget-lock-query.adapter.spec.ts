import { CategoryType } from '@/common/models/enums';
import { Category } from '@/modules/categories/domain/entities/category.entity';
import { ICategoryRepository } from '@/modules/categories/domain/repositories/category.repository.interface';
import { CategoryBudgetLockQueryAdapter } from '@/modules/categories/infrastructure/adapters/category-budget-lock-query.adapter';
import type { EntityManager } from 'typeorm';

describe('CategoryBudgetLockQueryAdapter', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const smallerNewParentId = '10000000-0000-4000-a000-000000000000';
  const rootId = '22222222-2222-4222-a222-222222222222';
  const childId = '33333333-3333-4333-a333-333333333333';
  const otherRootId = '55555555-5555-4555-a555-555555555555';

  let managerQuery: jest.Mock;
  let manager: EntityManager;
  let adapter: CategoryBudgetLockQueryAdapter;
  let categoryRepository: jest.Mocked<
    Pick<
      ICategoryRepository,
      'findByIdAndUserId' | 'findByIdAndUserIdForUpdate' | 'findByIdsAndUserIdForUpdate' | 'listByUserId'
    >
  >;

  const buildCategory = (
    overrides: Partial<{
      id: string;
      parentId: string | null;
      displayName: string;
      type: CategoryType;
      isSystem: boolean;
      isArchived: boolean;
    }> = {},
  ): Category => {
    const now = new Date('2026-12-01T00:00:00.000Z');
    const displayName = overrides.displayName ?? 'Alimentação';

    return Category.reconstitute(
      {
        userId,
        parentId: overrides.parentId !== undefined ? overrides.parentId : null,
        name: displayName.toLowerCase(),
        displayName,
        description: null,
        type: overrides.type ?? CategoryType.EXPENSE,
        colorToken: null,
        iconKey: null,
        isSystem: overrides.isSystem ?? false,
        includeInReports: true,
        isArchived: overrides.isArchived ?? false,
        archivedAt: overrides.isArchived ? now : null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      overrides.id ?? rootId,
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();

    managerQuery = jest.fn().mockResolvedValue(undefined);
    manager = {
      query: managerQuery,
    } as unknown as EntityManager;

    categoryRepository = {
      findByIdAndUserId: jest.fn(),
      findByIdAndUserIdForUpdate: jest.fn(),
      findByIdsAndUserIdForUpdate: jest.fn(),
      listByUserId: jest.fn(),
    };

    adapter = new CategoryBudgetLockQueryAdapter(categoryRepository as unknown as ICategoryRepository);
  });

  describe('lockCategoryWithParentForBudget', () => {
    it('locks root category inside a savepoint and returns eligibility snapshot', async () => {
      const root = buildCategory({ id: rootId, parentId: null, displayName: 'Alimentação' });
      categoryRepository.findByIdAndUserId.mockResolvedValue(root);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([root]);

      const snapshot = await adapter.lockCategoryWithParentForBudget(rootId, userId, { manager });

      expect(categoryRepository.findByIdAndUserId).toHaveBeenCalledWith(rootId, userId, { manager });
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith([rootId], userId, { manager });
      expect(categoryRepository.findByIdAndUserIdForUpdate).not.toHaveBeenCalled();
      expect(managerQuery.mock.calls).toEqual([
        ['SAVEPOINT sp_category_budget_lock'],
        ['RELEASE SAVEPOINT sp_category_budget_lock'],
      ]);
      expect(managerQuery.mock.invocationCallOrder[0]).toBeLessThan(
        categoryRepository.findByIdsAndUserIdForUpdate.mock.invocationCallOrder[0],
      );
      expect(categoryRepository.findByIdsAndUserIdForUpdate.mock.invocationCallOrder[0]).toBeLessThan(
        managerQuery.mock.invocationCallOrder[1],
      );
      expect(snapshot).toEqual({
        id: rootId,
        parentId: null,
        displayName: 'Alimentação',
        type: CategoryType.EXPENSE,
        canBeManagedByUser: true,
        isArchived: false,
      });
    });

    it('locks subcategory and its parent by [id, parentId] inside a savepoint and preserves eligibility flags', async () => {
      const child = buildCategory({
        id: childId,
        parentId: rootId,
        displayName: 'Mercado',
        isArchived: true,
        isSystem: true,
      });
      const root = buildCategory({ id: rootId, parentId: null });
      categoryRepository.findByIdAndUserId.mockResolvedValue(child);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([root, child]);

      const snapshot = await adapter.lockCategoryWithParentForBudget(childId, userId, { manager });

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith([childId, rootId], userId, {
        manager,
      });
      expect(categoryRepository.findByIdAndUserIdForUpdate).not.toHaveBeenCalled();
      expect(managerQuery.mock.calls).toEqual([
        ['SAVEPOINT sp_category_budget_lock'],
        ['RELEASE SAVEPOINT sp_category_budget_lock'],
      ]);
      expect(snapshot).toEqual({
        id: childId,
        parentId: rootId,
        displayName: 'Mercado',
        type: CategoryType.EXPENSE,
        canBeManagedByUser: false,
        isArchived: true,
      });
    });

    it('returns null when category does not exist initially or disappears before lock', async () => {
      categoryRepository.findByIdAndUserId.mockResolvedValue(null);

      await expect(adapter.lockCategoryWithParentForBudget(rootId, userId, { manager })).resolves.toBeNull();
      expect(categoryRepository.findByIdsAndUserIdForUpdate).not.toHaveBeenCalled();
      expect(managerQuery).not.toHaveBeenCalled();

      const root = buildCategory({ id: rootId, parentId: null });
      categoryRepository.findByIdAndUserId.mockResolvedValue(root);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([]);

      await expect(adapter.lockCategoryWithParentForBudget(rootId, userId, { manager })).resolves.toBeNull();
      expect(managerQuery.mock.calls).toEqual([
        ['SAVEPOINT sp_category_budget_lock'],
        ['RELEASE SAVEPOINT sp_category_budget_lock'],
      ]);
    });

    it('rolls back to savepoint and re-acquires [categoryId, newParentId] when parentId changes concurrently to a smaller UUID', async () => {
      const initialChild = buildCategory({ id: childId, parentId: rootId, displayName: 'Mercado' });
      const movedChild = buildCategory({ id: childId, parentId: smallerNewParentId, displayName: 'Mercado' });
      const newParent = buildCategory({ id: smallerNewParentId, parentId: null, displayName: 'Essenciais' });

      categoryRepository.findByIdAndUserId.mockResolvedValue(initialChild);
      categoryRepository.findByIdsAndUserIdForUpdate
        .mockResolvedValueOnce([movedChild])
        .mockResolvedValueOnce([newParent, movedChild]);

      const snapshot = await adapter.lockCategoryWithParentForBudget(childId, userId, { manager });

      expect(categoryRepository.findByIdAndUserIdForUpdate).not.toHaveBeenCalled();
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledTimes(2);
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenNthCalledWith(1, [childId, rootId], userId, {
        manager,
      });
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenNthCalledWith(
        2,
        [childId, smallerNewParentId],
        userId,
        { manager },
      );
      expect(managerQuery.mock.calls).toEqual([
        ['SAVEPOINT sp_category_budget_lock'],
        ['ROLLBACK TO SAVEPOINT sp_category_budget_lock'],
        ['RELEASE SAVEPOINT sp_category_budget_lock'],
        ['SAVEPOINT sp_category_budget_lock'],
        ['RELEASE SAVEPOINT sp_category_budget_lock'],
      ]);
      expect(managerQuery.mock.invocationCallOrder[2]).toBeLessThan(
        categoryRepository.findByIdsAndUserIdForUpdate.mock.invocationCallOrder[1],
      );
      expect(snapshot).toEqual({
        id: childId,
        parentId: smallerNewParentId,
        displayName: 'Mercado',
        type: CategoryType.EXPENSE,
        canBeManagedByUser: true,
        isArchived: false,
      });
    });

    it('throws explicit error when parentId keeps changing across MAX_LOCK_RETRIES attempts', async () => {
      const initialChild = buildCategory({ id: childId, parentId: rootId, displayName: 'Mercado' });
      categoryRepository.findByIdAndUserId.mockResolvedValue(initialChild);
      categoryRepository.findByIdsAndUserIdForUpdate
        .mockResolvedValueOnce([buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000001' })])
        .mockResolvedValueOnce([buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000002' })])
        .mockResolvedValueOnce([buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000003' })])
        .mockResolvedValueOnce([buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000004' })])
        .mockResolvedValueOnce([buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000005' })]);

      await expect(adapter.lockCategoryWithParentForBudget(childId, userId, { manager })).rejects.toThrow(
        'Could not acquire deterministic category hierarchy lock after concurrent updates.',
      );

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledTimes(5);
      expect(categoryRepository.findByIdAndUserIdForUpdate).not.toHaveBeenCalled();
      expect(managerQuery).toHaveBeenCalledTimes(15);
      expect(
        managerQuery.mock.calls.filter(([sql]) => sql === 'ROLLBACK TO SAVEPOINT sp_category_budget_lock'),
      ).toHaveLength(5);
    });

    it('throws when options.manager is omitted', async () => {
      await expect(adapter.lockCategoryWithParentForBudget(rootId, userId, {})).rejects.toThrow(/options\.manager/i);
    });
  });

  describe('lockCategoriesWithParentsForBudget', () => {
    it('returns empty map without querying repository when categoryIds is empty', async () => {
      const result = await adapter.lockCategoriesWithParentsForBudget([], userId, { manager });

      expect(result.size).toBe(0);
      expect(categoryRepository.listByUserId).not.toHaveBeenCalled();
      expect(categoryRepository.findByIdsAndUserIdForUpdate).not.toHaveBeenCalled();
      expect(managerQuery).not.toHaveBeenCalled();
    });

    it('deduplicates ids, includes initial parents, locks them inside a savepoint and returns snapshot map', async () => {
      const root = buildCategory({ id: rootId, parentId: null, displayName: 'Alimentação' });
      const child = buildCategory({ id: childId, parentId: rootId, displayName: 'Mercado' });
      const otherRoot = buildCategory({ id: otherRootId, parentId: null, displayName: 'Moradia', isArchived: true });

      categoryRepository.listByUserId.mockResolvedValue([root, child, otherRoot]);
      categoryRepository.findByIdsAndUserIdForUpdate.mockResolvedValue([root, child, otherRoot]);

      const result = await adapter.lockCategoriesWithParentsForBudget([childId, childId, otherRootId], userId, {
        manager,
      });

      expect(categoryRepository.listByUserId).toHaveBeenCalledWith(userId, true, { manager });
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledTimes(1);
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledWith(
        expect.arrayContaining([childId, rootId, otherRootId]),
        userId,
        { manager },
      );
      expect(categoryRepository.findByIdsAndUserIdForUpdate.mock.calls[0][0]).toHaveLength(3);
      expect(managerQuery.mock.calls).toEqual([
        ['SAVEPOINT sp_category_budget_lock'],
        ['RELEASE SAVEPOINT sp_category_budget_lock'],
      ]);

      expect(result.size).toBe(3);
      expect(result.get(childId)).toEqual({
        id: childId,
        parentId: rootId,
        displayName: 'Mercado',
        type: CategoryType.EXPENSE,
        canBeManagedByUser: true,
        isArchived: false,
      });
      expect(result.get(otherRootId)).toEqual({
        id: otherRootId,
        parentId: null,
        displayName: 'Moradia',
        type: CategoryType.EXPENSE,
        canBeManagedByUser: true,
        isArchived: true,
      });
    });

    it('rolls back to savepoint and re-locks complete batch when a category parentId changes concurrently', async () => {
      const initialChild = buildCategory({ id: childId, parentId: rootId, displayName: 'Mercado' });
      const movedChild = buildCategory({ id: childId, parentId: smallerNewParentId, displayName: 'Mercado' });
      const oldRoot = buildCategory({ id: rootId, parentId: null, displayName: 'Alimentação' });
      const newParent = buildCategory({ id: smallerNewParentId, parentId: null, displayName: 'Compras' });

      categoryRepository.listByUserId.mockResolvedValue([oldRoot, initialChild, newParent]);
      categoryRepository.findByIdsAndUserIdForUpdate
        .mockResolvedValueOnce([oldRoot, movedChild])
        .mockResolvedValueOnce([newParent, oldRoot, movedChild]);

      const result = await adapter.lockCategoriesWithParentsForBudget([childId], userId, { manager });

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledTimes(2);
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenNthCalledWith(1, [childId, rootId], userId, {
        manager,
      });
      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenNthCalledWith(
        2,
        expect.arrayContaining([childId, rootId, smallerNewParentId]),
        userId,
        { manager },
      );
      expect(categoryRepository.findByIdsAndUserIdForUpdate.mock.calls[1][0]).toHaveLength(3);
      expect(managerQuery.mock.calls).toEqual([
        ['SAVEPOINT sp_category_budget_lock'],
        ['ROLLBACK TO SAVEPOINT sp_category_budget_lock'],
        ['RELEASE SAVEPOINT sp_category_budget_lock'],
        ['SAVEPOINT sp_category_budget_lock'],
        ['RELEASE SAVEPOINT sp_category_budget_lock'],
      ]);
      expect(managerQuery.mock.invocationCallOrder[2]).toBeLessThan(
        categoryRepository.findByIdsAndUserIdForUpdate.mock.invocationCallOrder[1],
      );
      expect(result.get(childId)?.parentId).toBe(smallerNewParentId);
      expect(result.get(smallerNewParentId)).toEqual({
        id: smallerNewParentId,
        parentId: null,
        displayName: 'Compras',
        type: CategoryType.EXPENSE,
        canBeManagedByUser: true,
        isArchived: false,
      });
    });

    it('throws explicit error when missing parents keep changing across MAX_LOCK_RETRIES attempts', async () => {
      const initialChild = buildCategory({ id: childId, parentId: rootId, displayName: 'Mercado' });
      const oldRoot = buildCategory({ id: rootId, parentId: null, displayName: 'Alimentação' });

      categoryRepository.listByUserId.mockResolvedValue([oldRoot, initialChild]);
      categoryRepository.findByIdsAndUserIdForUpdate
        .mockResolvedValueOnce([
          oldRoot,
          buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000001' }),
        ])
        .mockResolvedValueOnce([
          oldRoot,
          buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000002' }),
        ])
        .mockResolvedValueOnce([
          oldRoot,
          buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000003' }),
        ])
        .mockResolvedValueOnce([
          oldRoot,
          buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000004' }),
        ])
        .mockResolvedValueOnce([
          oldRoot,
          buildCategory({ id: childId, parentId: '10000000-0000-4000-a000-000000000005' }),
        ]);

      await expect(adapter.lockCategoriesWithParentsForBudget([childId], userId, { manager })).rejects.toThrow(
        'Could not acquire deterministic category hierarchy lock after concurrent updates.',
      );

      expect(categoryRepository.findByIdsAndUserIdForUpdate).toHaveBeenCalledTimes(5);
      expect(
        managerQuery.mock.calls.filter(([sql]) => sql === 'ROLLBACK TO SAVEPOINT sp_category_budget_lock'),
      ).toHaveLength(5);
    });

    it('throws when options.manager is omitted', async () => {
      await expect(adapter.lockCategoriesWithParentsForBudget([rootId], userId, {})).rejects.toThrow(
        /options\.manager/i,
      );
    });
  });
});
