/* eslint-disable @typescript-eslint/unbound-method */
import { ColorToken, IconKey } from '@/common/models/enums';
import { AggregateAmountOutOfRangeError } from '@/shared/application';
import { BudgetOverviewQueryRepository } from '@/modules/budgets/infrastructure/persistence/budget-overview-query.repository';
import type { DataSource, EntityManager } from 'typeorm';

describe('BudgetOverviewQueryRepository', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const budgetId = '22222222-2222-4222-a222-222222222222';
  const categoryId = '33333333-3333-4333-a333-333333333333';
  const parentId = '44444444-4444-4444-a444-444444444444';

  let repository: BudgetOverviewQueryRepository;
  let dataSource: jest.Mocked<DataSource>;
  let manager: jest.Mocked<EntityManager>;

  beforeEach(() => {
    jest.clearAllMocks();

    dataSource = {
      query: jest.fn(),
    } as unknown as jest.Mocked<DataSource>;

    manager = {
      query: jest.fn(),
    } as unknown as jest.Mocked<EntityManager>;

    repository = new BudgetOverviewQueryRepository(dataSource);
  });

  describe('listBudgetsWithCategoriesByMonth', () => {
    it('queries budgets joined with category and parent projections and converts bigint limit_cents safely', async () => {
      const createdAt = new Date('2026-12-01T12:00:00.000Z');
      const updatedAt = new Date('2026-12-02T12:00:00.000Z');

      dataSource.query.mockResolvedValue([
        {
          budget_id: budgetId,
          category_id: categoryId,
          year_month: '2026-12',
          limit_cents: '50000',
          created_at: createdAt,
          updated_at: updatedAt,
          category_display_name: 'Energéticos',
          category_color_token: ColorToken.AMBER,
          category_icon_key: IconKey.SHOPPING_CART,
          category_is_archived: false,
          category_sort_order: 1,
          parent_id: parentId,
          parent_display_name: 'Alimentação',
          parent_color_token: ColorToken.ORANGE,
          parent_icon_key: IconKey.UTENSILS,
          parent_is_archived: false,
        },
      ]);

      const rows = await repository.listBudgetsWithCategoriesByMonth(userId, '2026-12');

      expect(dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('ORDER BY c."sort_order" ASC, c."display_name" ASC, b."created_at" ASC'),
        [userId, '2026-12'],
      );
      expect(rows).toEqual([
        {
          budgetId,
          categoryId,
          yearMonth: '2026-12',
          limitCents: 50000,
          createdAt,
          updatedAt,
          categoryDisplayName: 'Energéticos',
          categoryColorToken: ColorToken.AMBER,
          categoryIconKey: IconKey.SHOPPING_CART,
          categoryIsArchived: false,
          categorySortOrder: 1,
          parentId,
          parentDisplayName: 'Alimentação',
          parentColorToken: ColorToken.ORANGE,
          parentIconKey: IconKey.UTENSILS,
          parentIsArchived: false,
        },
      ]);
    });

    it('uses transaction manager when provided and preserves null parent metadata for root categories', async () => {
      manager.query.mockResolvedValue([
        {
          budget_id: budgetId,
          category_id: parentId,
          year_month: '2026-12',
          limit_cents: '100000',
          created_at: '2026-12-01T12:00:00.000Z',
          updated_at: '2026-12-01T12:00:00.000Z',
          category_display_name: 'Alimentação',
          category_color_token: null,
          category_icon_key: null,
          category_is_archived: false,
          category_sort_order: '0',
          parent_id: null,
          parent_display_name: null,
          parent_color_token: null,
          parent_icon_key: null,
          parent_is_archived: null,
        },
      ]);

      const rows = await repository.listBudgetsWithCategoriesByMonth(userId, '2026-12', { manager });

      expect(dataSource.query).not.toHaveBeenCalled();
      expect(manager.query).toHaveBeenCalledTimes(1);
      expect(rows[0].parentId).toBeNull();
      expect(rows[0].parentIsArchived).toBeNull();
      expect(rows[0].categorySortOrder).toBe(0);
      expect(rows[0].createdAt).toEqual(new Date('2026-12-01T12:00:00.000Z'));
    });

    it('throws when limit_cents exceeds safe integer range', async () => {
      dataSource.query.mockResolvedValue([
        {
          budget_id: budgetId,
          category_id: categoryId,
          year_month: '2026-12',
          limit_cents: '9007199254740992',
          created_at: new Date(),
          updated_at: new Date(),
          category_display_name: 'Test',
          category_color_token: null,
          category_icon_key: null,
          category_is_archived: false,
          category_sort_order: 0,
          parent_id: null,
          parent_display_name: null,
          parent_color_token: null,
          parent_icon_key: null,
          parent_is_archived: null,
        },
      ]);

      await expect(repository.listBudgetsWithCategoriesByMonth(userId, '2026-12')).rejects.toThrow(
        AggregateAmountOutOfRangeError,
      );
    });
  });

  describe('listCategoryMonthlyConsumption', () => {
    it('returns empty array without querying database when budgetedCategoryIds is empty', async () => {
      const result = await repository.listCategoryMonthlyConsumption({
        userId,
        monthStart: '2026-12-01',
        monthEnd: '2026-12-31',
        budgetedCategoryIds: [],
        budgetedRootCategoryIds: [],
      });

      expect(result).toEqual([]);
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('aggregates EFFECTIVE and PENDING expense consumption and converts bigint fields safely', async () => {
      dataSource.query.mockResolvedValue([
        {
          category_id: categoryId,
          parent_id: parentId,
          spent_effective_cents: '12000',
          committed_pending_cents: '8000',
          transaction_count: 4,
        },
      ]);

      const result = await repository.listCategoryMonthlyConsumption({
        userId,
        monthStart: '2026-12-01',
        monthEnd: '2026-12-31',
        budgetedCategoryIds: [parentId, categoryId],
        budgetedRootCategoryIds: [parentId],
      });

      expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('tx."type" = \'EXPENSE\''), [
        userId,
        '2026-12-01',
        '2026-12-31',
        [parentId, categoryId],
        [parentId],
      ]);
      expect(result).toEqual([
        {
          categoryId,
          parentId,
          spentEffectiveCents: 12000,
          committedPendingCents: 8000,
          transactionCount: 4,
        },
      ]);
    });
  });

  describe('getOperationalCashSnapshot', () => {
    it('queries operational vs reserve EFFECTIVE balances and operational PENDING totals up to monthEnd', async () => {
      dataSource.query.mockResolvedValue([
        {
          operational_balance_cents: '150000',
          reserve_balance_cents: '20000',
          pending_expenses_cents: '20000',
          pending_income_cents: '40000',
        },
      ]);

      const result = await repository.getOperationalCashSnapshot(userId, '2026-12-31');

      const [sql, params] = dataSource.query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain("account.\"account_type\" IN ('BANK', 'CASH', 'INVESTMENT')");
      expect(sql).toContain('account."is_archived" = false');
      expect(sql).toContain('account."include_in_total" = true');
      expect(sql).toContain('tx."type" = \'TRANSFER\'');
      expect(sql).toContain('tx."type" = \'ADJUSTMENT\' AND tx."direction" = \'INCREASE\'');
      expect(sql).toContain('tx."date" <= $2::date');
      expect(params).toEqual([userId, '2026-12-31']);
      expect(result).toEqual({
        operationalBalanceCents: 150000,
        reserveBalanceCents: 20000,
        pendingExpensesCents: 20000,
        pendingIncomeCents: 40000,
      });
    });

    it('defaults missing row values to 0', async () => {
      dataSource.query.mockResolvedValue([]);

      const result = await repository.getOperationalCashSnapshot(userId, '2026-12-31');

      expect(result).toEqual({
        operationalBalanceCents: 0,
        reserveBalanceCents: 0,
        pendingExpensesCents: 0,
        pendingIncomeCents: 0,
      });
    });
  });

  describe('getFuturePendingSnapshot', () => {
    it('queries PENDING operational expenses and incomes strictly within monthStart and monthEnd', async () => {
      dataSource.query.mockResolvedValue([
        {
          pending_expenses_cents: '20000',
          pending_income_cents: '350000',
        },
      ]);

      const result = await repository.getFuturePendingSnapshot({
        userId,
        monthStart: '2027-01-01',
        monthEnd: '2027-01-31',
      });

      const [sql, params] = dataSource.query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain("account.\"account_type\" IN ('BANK', 'CASH')");
      expect(sql).toContain('tx."status" = \'PENDING\'');
      expect(sql).toContain('tx."date" >= $2::date');
      expect(sql).toContain('tx."date" <= $3::date');
      expect(params).toEqual([userId, '2027-01-01', '2027-01-31']);
      expect(result).toEqual({
        pendingExpensesCents: 20000,
        pendingIncomeCents: 350000,
      });
    });
  });
});
