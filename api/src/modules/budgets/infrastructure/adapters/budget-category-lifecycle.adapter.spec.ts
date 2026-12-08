/* eslint-disable @typescript-eslint/unbound-method */
import { BudgetCategoryLifecycleAdapter } from '@/modules/budgets/infrastructure/adapters/budget-category-lifecycle.adapter';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';
import { EntityManager, UpdateQueryBuilder } from 'typeorm';

describe('BudgetCategoryLifecycleAdapter', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const sourceCategoryId = '22222222-2222-4222-a222-222222222222';
  const targetCategoryId = '33333333-3333-4333-a333-333333333333';
  const targetParentId = '44444444-4444-4444-a444-444444444444';
  const newParentId = '55555555-5555-4555-a555-555555555555';

  let adapter: BudgetCategoryLifecycleAdapter;
  let manager: jest.Mocked<EntityManager>;
  let updateQb: jest.Mocked<UpdateQueryBuilder<BudgetOrmEntity>>;

  beforeEach(() => {
    jest.clearAllMocks();

    updateQb = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 0 }),
    } as unknown as jest.Mocked<UpdateQueryBuilder<BudgetOrmEntity>>;

    manager = {
      query: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(updateQb),
    } as unknown as jest.Mocked<EntityManager>;

    adapter = new BudgetCategoryLifecycleAdapter();
  });

  describe('countByCategoryId', () => {
    it('returns the count of budgets linked to the category for the user', async () => {
      manager.query.mockResolvedValueOnce([{ total: 3 }]);

      const count = await adapter.countByCategoryId(sourceCategoryId, userId, { manager });

      expect(count).toBe(3);
      expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('COUNT(*)::int AS "total"'), [
        sourceCategoryId,
        userId,
      ]);
    });
  });

  describe('findTargetParentIdForLock', () => {
    it('returns parent_id when target is a subcategory', async () => {
      manager.query.mockResolvedValueOnce([{ parent_id: targetParentId }]);

      const result = await adapter.findTargetParentIdForLock(targetCategoryId, userId, { manager });

      expect(result).toBe(targetParentId);
      expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('SELECT "parent_id"'), [
        targetCategoryId,
        userId,
      ]);
    });

    it('returns null when target is root or missing', async () => {
      manager.query.mockResolvedValueOnce([{ parent_id: null }]);

      const result = await adapter.findTargetParentIdForLock(targetCategoryId, userId, { manager });

      expect(result).toBeNull();
    });
  });

  describe('validateAndMoveBudgetsForMerge', () => {
    it('returns SAME_MONTH_CONFLICT (Case C) sorted ASC without updating budgets', async () => {
      manager.query.mockResolvedValueOnce([{ year_month: '2026-11' }, { year_month: '2026-12' }]);

      const result = await adapter.validateAndMoveBudgetsForMerge(
        {
          userId,
          sourceCategoryId,
          targetCategoryId,
          targetParentId,
        },
        { manager },
      );

      expect(result).toEqual({
        ok: false,
        reason: 'SAME_MONTH_CONFLICT',
        conflictingYearMonths: ['2026-11', '2026-12'],
      });
      expect(manager.query).toHaveBeenCalledTimes(1);
      expect(manager.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('returns HIERARCHY_LIMIT_EXCEEDED for Case A when targetParent limit would be exceeded', async () => {
      manager.query.mockResolvedValueOnce([]).mockResolvedValueOnce([
        {
          year_month: '2026-12',
          parent_category_id: targetParentId,
          parent_limit_cents: '50000',
          projected_children_sum_cents: '65000',
        },
      ]);

      const result = await adapter.validateAndMoveBudgetsForMerge(
        {
          userId,
          sourceCategoryId,
          targetCategoryId,
          targetParentId,
        },
        { manager },
      );

      expect(result).toEqual({
        ok: false,
        reason: 'HIERARCHY_LIMIT_EXCEEDED',
        conflicts: [
          {
            yearMonth: '2026-12',
            parentCategoryId: targetParentId,
            parentLimitCents: 50000,
            projectedChildrenSumCents: 65000,
          },
        ],
      });
      expect(manager.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('excludes sourceCategoryId in Case A query so merging sibling subcategories does not double count', async () => {
      manager.query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
      updateQb.execute.mockResolvedValueOnce({ affected: 2, raw: [], generatedMaps: [] });

      const result = await adapter.validateAndMoveBudgetsForMerge(
        {
          userId,
          sourceCategoryId,
          targetCategoryId,
          targetParentId,
        },
        { manager },
      );

      expect(result).toEqual({ ok: true, movedCount: 2 });
      const caseACall = manager.query.mock.calls[1];
      expect(caseACall[0]).toContain('c_child."id" <> $2');
      expect(caseACall[1]).toEqual([userId, sourceCategoryId, targetParentId]);
      expect(updateQb.set).toHaveBeenCalledWith({ category_id: targetCategoryId });
      expect(updateQb.where).toHaveBeenCalledWith('user_id = :userId', { userId });
      expect(updateQb.andWhere).toHaveBeenCalledWith('category_id = :sourceCategoryId', { sourceCategoryId });
    });

    it('returns HIERARCHY_LIMIT_EXCEEDED for Case B when target root has budgeted children exceeding source limit', async () => {
      manager.query.mockResolvedValueOnce([]).mockResolvedValueOnce([
        {
          year_month: '2026-12',
          parent_category_id: targetCategoryId,
          parent_limit_cents: '10000',
          projected_children_sum_cents: '15000',
        },
      ]);

      const result = await adapter.validateAndMoveBudgetsForMerge(
        {
          userId,
          sourceCategoryId,
          targetCategoryId,
          targetParentId: null,
        },
        { manager },
      );

      expect(result).toEqual({
        ok: false,
        reason: 'HIERARCHY_LIMIT_EXCEEDED',
        conflicts: [
          {
            yearMonth: '2026-12',
            parentCategoryId: targetCategoryId,
            parentLimitCents: 10000,
            projectedChildrenSumCents: 15000,
          },
        ],
      });
      expect(manager.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('excludes sourceCategoryId in Case B query when merging a child category into its own parent', async () => {
      manager.query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
      updateQb.execute.mockResolvedValueOnce({ affected: 1, raw: [], generatedMaps: [] });

      const result = await adapter.validateAndMoveBudgetsForMerge(
        {
          userId,
          sourceCategoryId,
          targetCategoryId,
          targetParentId: null,
        },
        { manager },
      );

      expect(result).toEqual({ ok: true, movedCount: 1 });
      const caseBCall = manager.query.mock.calls[1];
      expect(caseBCall[0]).toContain('c_child."id" <> $2');
      expect(caseBCall[1]).toEqual([userId, sourceCategoryId, targetCategoryId]);
    });
  });

  describe('validateMoveParentForBudgets', () => {
    it('returns ok: true when moving under newParentId causes no limit conflicts', async () => {
      manager.query.mockResolvedValueOnce([]);

      const result = await adapter.validateMoveParentForBudgets(
        {
          userId,
          categoryId: sourceCategoryId,
          newParentId,
        },
        { manager },
      );

      expect(result).toEqual({ ok: true });
      expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('c_child."id" <> $2'), [
        userId,
        sourceCategoryId,
        newParentId,
      ]);
    });

    it('returns ok: false with conflicts when projected children sum exceeds newParent limit', async () => {
      manager.query.mockResolvedValueOnce([
        {
          year_month: '2026-10',
          parent_category_id: newParentId,
          parent_limit_cents: '40000',
          projected_children_sum_cents: '55000',
        },
      ]);

      const result = await adapter.validateMoveParentForBudgets(
        {
          userId,
          categoryId: sourceCategoryId,
          newParentId,
        },
        { manager },
      );

      expect(result).toEqual({
        ok: false,
        conflicts: [
          {
            yearMonth: '2026-10',
            parentCategoryId: newParentId,
            parentLimitCents: 40000,
            projectedChildrenSumCents: 55000,
          },
        ],
      });
    });
  });
});
