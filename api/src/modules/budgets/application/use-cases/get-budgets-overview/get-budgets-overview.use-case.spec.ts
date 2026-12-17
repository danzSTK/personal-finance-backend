/* eslint-disable @typescript-eslint/unbound-method */
import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { ColorToken, IconKey } from '@/common/models/enums';
import { GetBudgetsOverviewUseCase } from '@/modules/budgets/application/use-cases/get-budgets-overview/get-budgets-overview.use-case';
import { BudgetPacingStatus, BudgetPeriodType } from '@/modules/budgets/domain/enums';
import {
  BudgetOverviewRow,
  CategoryMonthlyConsumptionRow,
  IBudgetOverviewQueryRepository,
} from '@/modules/budgets/domain/repositories';
import { AggregateAmountOutOfRangeError } from '@/shared/application';
import { Test, TestingModule } from '@nestjs/testing';

describe('GetBudgetsOverviewUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const catAlimentacaoId = '22222222-2222-4222-a222-222222222222';
  const catMercadoId = '33333333-3333-4333-a333-333333333333';
  const catPadariaArchivedId = '44444444-4444-4444-a444-444444444444';
  const catLazerId = '55555555-5555-4555-a555-555555555555';
  const catMoradiaId = '66666666-6666-4666-a666-666666666666';
  const catEnergiaId = '77777777-7777-4777-a777-777777777777';
  const now = new Date('2026-12-03T15:00:00.000Z'); // 2026-12-03 12:00 BRT

  let useCase: GetBudgetsOverviewUseCase;
  let overviewQueryRepository: jest.Mocked<IBudgetOverviewQueryRepository>;

  const buildRow = (
    overrides: Partial<BudgetOverviewRow> &
      Pick<BudgetOverviewRow, 'budgetId' | 'categoryId' | 'limitCents' | 'categoryDisplayName'>,
  ): BudgetOverviewRow => ({
    yearMonth: '2026-12',
    createdAt: new Date('2026-12-01T12:00:00.000Z'),
    updatedAt: new Date('2026-12-01T12:00:00.000Z'),
    categoryColorToken: ColorToken.ORANGE,
    categoryIconKey: IconKey.UTENSILS,
    categoryIsArchived: false,
    categorySortOrder: 0,
    parentId: null,
    parentDisplayName: null,
    parentColorToken: null,
    parentIconKey: null,
    parentIsArchived: null,
    ...overrides,
  });

  beforeEach(async () => {
    jest.clearAllMocks();

    overviewQueryRepository = {
      listBudgetsWithCategoriesByMonth: jest.fn().mockResolvedValue([]),
      listCategoryMonthlyConsumption: jest.fn().mockResolvedValue([]),
      getOperationalCashSnapshot: jest.fn().mockResolvedValue({
        operationalBalanceCents: 0,
        reserveBalanceCents: 0,
        pendingExpensesCents: 0,
        pendingIncomeCents: 0,
      }),
      getFuturePendingSnapshot: jest.fn().mockResolvedValue({
        pendingExpensesCents: 0,
        pendingIncomeCents: 0,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GetBudgetsOverviewUseCase,
        { provide: IBudgetOverviewQueryRepository, useValue: overviewQueryRepository },
      ],
    }).compile();

    useCase = module.get(GetBudgetsOverviewUseCase);
  });

  describe('empty month', () => {
    it('skips consumption query when user has no budgets in the month and still computes CURRENT summary', async () => {
      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([]);
      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 100000,
        reserveBalanceCents: 50000,
        pendingExpensesCents: 12000,
        pendingIncomeCents: 30000,
      });

      const result = await useCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        now,
      });

      expect(overviewQueryRepository.listCategoryMonthlyConsumption).not.toHaveBeenCalled();
      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW);
      expect(result.yearMonth).toBe('2026-12');
      expect(result.periodType).toBe(BudgetPeriodType.CURRENT);
      expect(result.items).toEqual([]);
      expect(result.summary).toEqual({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
        operationalBalanceCents: 100000,
        reserveBalanceCents: 50000,
        totalBudgetedCents: 0,
        pendingExpensesCents: 12000,
        unspentBudgetsCents: 0,
        committedTotalCents: 12000,
        safeToSpendCents: 88000,
        pendingIncomeCents: 30000,
        projectedSafeToSpendCents: 118000,
      });
    });
  });

  describe('hierarchical tree and subtree aggregation', () => {
    it('rolls all subtree consumption into budgeted root (including unbudgeted/archived children) and elevates orphan-parent budgeted subcategories to top level without double counting', async () => {
      const rows: BudgetOverviewRow[] = [
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          limitCents: 50000,
          categoryDisplayName: 'Alimentação',
          categorySortOrder: 1,
        }),
        buildRow({
          budgetId: 'b-mercado',
          categoryId: catMercadoId,
          limitCents: 20000,
          categoryDisplayName: 'Mercado',
          categorySortOrder: 2,
          parentId: catAlimentacaoId,
          parentDisplayName: 'Alimentação',
          parentColorToken: ColorToken.ORANGE,
          parentIconKey: IconKey.UTENSILS,
          parentIsArchived: false,
        }),
        buildRow({
          budgetId: 'b-energia',
          categoryId: catEnergiaId,
          limitCents: 15000,
          categoryDisplayName: 'Energia',
          categorySortOrder: 3,
          parentId: catMoradiaId, // Moradia is NOT budgeted!
          parentDisplayName: 'Moradia',
          parentColorToken: ColorToken.BLUE,
          parentIconKey: IconKey.HOME,
          parentIsArchived: false,
        }),
      ];

      const consumption: CategoryMonthlyConsumptionRow[] = [
        {
          categoryId: catAlimentacaoId,
          parentId: null,
          spentEffectiveCents: 5000,
          committedPendingCents: 0,
          transactionCount: 1,
        },
        {
          categoryId: catMercadoId,
          parentId: catAlimentacaoId,
          spentEffectiveCents: 10000,
          committedPendingCents: 2000,
          transactionCount: 2,
        },
        {
          categoryId: catPadariaArchivedId, // archived/unbudgeted child under Alimentação
          parentId: catAlimentacaoId,
          spentEffectiveCents: 3000,
          committedPendingCents: 0,
          transactionCount: 1,
        },
        {
          categoryId: catEnergiaId,
          parentId: catMoradiaId,
          spentEffectiveCents: 5000,
          committedPendingCents: 0,
          transactionCount: 1,
        },
      ];

      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue(rows);
      overviewQueryRepository.listCategoryMonthlyConsumption.mockResolvedValue(consumption);
      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 100000,
        reserveBalanceCents: 0,
        pendingExpensesCents: 2000,
        pendingIncomeCents: 0,
      });

      const result = await useCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        now,
      });

      expect(overviewQueryRepository.listCategoryMonthlyConsumption).toHaveBeenCalledWith({
        userId,
        monthStart: '2026-12-01',
        monthEnd: '2026-12-31',
        budgetedCategoryIds: [catAlimentacaoId, catMercadoId, catEnergiaId],
        budgetedRootCategoryIds: [catAlimentacaoId],
      });

      // Top level has Alimentação + Energia (Mercado nested inside Alimentação)
      expect(result.items).toHaveLength(2);

      const alimentacao = result.items[0];
      expect(alimentacao.id).toBe('b-alim');
      expect(alimentacao.spentEffectiveCents).toBe(18000); // 5000 + 10000 + 3000
      expect(alimentacao.committedPendingCents).toBe(2000);
      expect(alimentacao.consumedTotalCents).toBe(20000);
      expect(alimentacao.remainingCents).toBe(30000);
      expect(alimentacao.transactionCount).toBe(4);
      expect(alimentacao.subcategoriesAllocatedCents).toBe(20000);
      expect(alimentacao.subcategoriesUnallocatedCents).toBe(30000);
      expect(alimentacao.category.parent).toBeNull();
      expect(alimentacao.subcategories).toHaveLength(1);
      expect(alimentacao.subcategories[0].id).toBe('b-mercado');
      expect(alimentacao.subcategories[0].consumedTotalCents).toBe(12000);
      expect(alimentacao.subcategories[0].subcategoriesAllocatedCents).toBeNull();
      expect(alimentacao.subcategories[0].subcategoriesUnallocatedCents).toBeNull();

      const energia = result.items[1];
      expect(energia.id).toBe('b-energia');
      expect(energia.category.parent).toEqual({
        id: catMoradiaId,
        displayName: 'Moradia',
        colorToken: ColorToken.BLUE,
        iconKey: IconKey.HOME,
        isArchived: false,
      });
      expect(energia.remainingCents).toBe(10000);

      // Summary sums only E_top: Alimentação (50000 / rem 30000) + Energia (15000 / rem 10000)
      expect(result.summary).toMatchObject({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
        totalBudgetedCents: 65000,
        unspentBudgetsCents: 40000,
        committedTotalCents: 42000,
        safeToSpendCents: 58000,
      });
    });
  });

  describe('Safe-to-Spend 6-step invariance table', () => {
    const setupBudgets = (
      alimentacaoConsumption: { effective: number; pending: number },
      lazerConsumption: { effective: number; pending: number },
    ): void => {
      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          limitCents: 50000,
          categoryDisplayName: 'Alimentação',
        }),
        buildRow({
          budgetId: 'b-lazer',
          categoryId: catLazerId,
          limitCents: 20000,
          categoryDisplayName: 'Lazer',
        }),
      ]);

      overviewQueryRepository.listCategoryMonthlyConsumption.mockResolvedValue([
        {
          categoryId: catAlimentacaoId,
          parentId: null,
          spentEffectiveCents: alimentacaoConsumption.effective,
          committedPendingCents: alimentacaoConsumption.pending,
          transactionCount: 1,
        },
        {
          categoryId: catLazerId,
          parentId: null,
          spentEffectiveCents: lazerConsumption.effective,
          committedPendingCents: lazerConsumption.pending,
          transactionCount: 1,
        },
      ]);
    };

    it('step 1: initial state produces safeToSpendCents = 68000', async () => {
      setupBudgets({ effective: 0, pending: 8000 }, { effective: 0, pending: 0 });
      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 150000,
        reserveBalanceCents: 20000,
        pendingExpensesCents: 20000, // 12000 unbudgeted rent + 8000 Mercado PENDING
        pendingIncomeCents: 40000,
      });

      const result = await useCase.execute({ userId, timezone: 'America/Sao_Paulo', now });

      expect(result.summary).toEqual({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
        operationalBalanceCents: 150000,
        reserveBalanceCents: 20000,
        totalBudgetedCents: 70000,
        pendingExpensesCents: 20000,
        unspentBudgetsCents: 62000,
        committedTotalCents: 82000,
        safeToSpendCents: 68000,
        pendingIncomeCents: 40000,
        projectedSafeToSpendCents: 108000,
      });
    });

    it('step 2: spending 10000 EFFECTIVE within Alimentação budget keeps safeToSpendCents = 68000', async () => {
      setupBudgets({ effective: 10000, pending: 8000 }, { effective: 0, pending: 0 });
      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 140000,
        reserveBalanceCents: 20000,
        pendingExpensesCents: 20000,
        pendingIncomeCents: 40000,
      });

      const result = await useCase.execute({ userId, timezone: 'America/Sao_Paulo', now });

      expect(result.summary).toMatchObject({
        operationalBalanceCents: 140000,
        unspentBudgetsCents: 52000,
        committedTotalCents: 72000,
        safeToSpendCents: 68000,
        projectedSafeToSpendCents: 108000,
      });
    });

    it('step 3: paying PENDING Mercado (8000 PENDING -> EFFECTIVE) keeps safeToSpendCents = 68000', async () => {
      setupBudgets({ effective: 18000, pending: 0 }, { effective: 0, pending: 0 });
      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 132000,
        reserveBalanceCents: 20000,
        pendingExpensesCents: 12000,
        pendingIncomeCents: 40000,
      });

      const result = await useCase.execute({ userId, timezone: 'America/Sao_Paulo', now });

      expect(result.summary).toMatchObject({
        operationalBalanceCents: 132000,
        pendingExpensesCents: 12000,
        unspentBudgetsCents: 52000,
        committedTotalCents: 64000,
        safeToSpendCents: 68000,
      });
    });

    it('step 4: adding 5000 PENDING expense inside Lazer keeps safeToSpendCents = 68000 without double counting', async () => {
      setupBudgets({ effective: 18000, pending: 0 }, { effective: 0, pending: 5000 });
      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 132000,
        reserveBalanceCents: 20000,
        pendingExpensesCents: 17000,
        pendingIncomeCents: 40000,
      });

      const result = await useCase.execute({ userId, timezone: 'America/Sao_Paulo', now });

      expect(result.summary).toMatchObject({
        operationalBalanceCents: 132000,
        pendingExpensesCents: 17000,
        unspentBudgetsCents: 47000,
        committedTotalCents: 64000,
        safeToSpendCents: 68000,
      });
    });

    it('step 5: exceeding Lazer budget by +3000 reduces safeToSpendCents by exactly 3000 to 65000', async () => {
      setupBudgets({ effective: 18000, pending: 0 }, { effective: 18000, pending: 5000 }); // Lazer 23000 > 20000
      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 114000,
        reserveBalanceCents: 20000,
        pendingExpensesCents: 17000,
        pendingIncomeCents: 40000,
      });

      const result = await useCase.execute({ userId, timezone: 'America/Sao_Paulo', now });

      expect(result.summary).toMatchObject({
        operationalBalanceCents: 114000,
        pendingExpensesCents: 17000,
        unspentBudgetsCents: 32000,
        committedTotalCents: 49000,
        safeToSpendCents: 65000,
      });
    });

    it('step 6: transferring 20000 EFFECTIVE to INVESTMENT lowers safeToSpendCents to 45000 and raises reserveBalanceCents to 40000', async () => {
      setupBudgets({ effective: 18000, pending: 0 }, { effective: 18000, pending: 5000 });
      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 94000,
        reserveBalanceCents: 40000,
        pendingExpensesCents: 17000,
        pendingIncomeCents: 40000,
      });

      const result = await useCase.execute({ userId, timezone: 'America/Sao_Paulo', now });

      expect(result.summary).toMatchObject({
        operationalBalanceCents: 94000,
        reserveBalanceCents: 40000,
        committedTotalCents: 49000,
        safeToSpendCents: 45000,
        projectedSafeToSpendCents: 85000,
      });
    });

    it('preserves negative safeToSpendCents without clamping and keeps pendingIncomeCents isolated in projectedSafeToSpendCents', async () => {
      setupBudgets({ effective: 0, pending: 0 }, { effective: 0, pending: 0 });
      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 30000,
        reserveBalanceCents: 100000,
        pendingExpensesCents: 10000,
        pendingIncomeCents: 50000,
      });

      const result = await useCase.execute({ userId, timezone: 'America/Sao_Paulo', now });

      expect(result.summary).toMatchObject({
        operationalBalanceCents: 30000,
        committedTotalCents: 80000, // 10000 + 70000
        safeToSpendCents: -50000,
        pendingIncomeCents: 50000,
        projectedSafeToSpendCents: 0,
      });
    });
  });

  describe('PAST and FUTURE periods', () => {
    it('computes PAST summary over topLevelEnvelopes while counting exceededBudgetsCount across all items (parents + subcategories)', async () => {
      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          yearMonth: '2026-11',
          limitCents: 50000,
          categoryDisplayName: 'Alimentação',
        }),
        buildRow({
          budgetId: 'b-mercado',
          categoryId: catMercadoId,
          yearMonth: '2026-11',
          limitCents: 5000,
          categoryDisplayName: 'Mercado',
          parentId: catAlimentacaoId,
          parentDisplayName: 'Alimentação',
        }),
      ]);

      overviewQueryRepository.listCategoryMonthlyConsumption.mockResolvedValue([
        {
          categoryId: catAlimentacaoId,
          parentId: null,
          spentEffectiveCents: 33000,
          committedPendingCents: 0,
          transactionCount: 3,
        },
        {
          categoryId: catMercadoId,
          parentId: catAlimentacaoId,
          spentEffectiveCents: 6000,
          committedPendingCents: 1000, // Mercado total 7000 > 5000 (EXCEEDED), while Alimentação total 40000 < 50000 (ON_TRACK)
          transactionCount: 2,
        },
      ]);

      const result = await useCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        yearMonth: '2026-11',
        now,
      });

      expect(overviewQueryRepository.getOperationalCashSnapshot).not.toHaveBeenCalled();
      expect(overviewQueryRepository.getFuturePendingSnapshot).not.toHaveBeenCalled();
      expect(result.periodType).toBe(BudgetPeriodType.PAST);
      expect(result.calendar.dayOfMonth).toBe(30);
      expect(result.calendar.remainingDays).toBe(0);
      expect(result.items[0].dailyAllowanceCents).toBeNull();
      expect(result.items[0].status).toBe(BudgetPacingStatus.WARNING); // 40000/50000 = 80%
      expect(result.items[0].subcategories[0].status).toBe(BudgetPacingStatus.EXCEEDED);
      expect(result.summary).toEqual({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST,
        totalBudgetedCents: 50000,
        totalSpentEffectiveCents: 39000,
        totalCommittedPendingCents: 1000,
        totalConsumedCents: 40000,
        totalRemainingCents: 10000,
        totalExceededCents: 0,
        netVarianceCents: 10000,
        budgetsCount: 2,
        exceededBudgetsCount: 1,
      });
    });

    it('computes FUTURE summary using getFuturePendingSnapshot strictly inside the future month', async () => {
      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          yearMonth: '2027-01',
          limitCents: 50000,
          categoryDisplayName: 'Alimentação',
        }),
        buildRow({
          budgetId: 'b-lazer',
          categoryId: catLazerId,
          yearMonth: '2027-01',
          limitCents: 20000,
          categoryDisplayName: 'Lazer',
        }),
      ]);

      overviewQueryRepository.listCategoryMonthlyConsumption.mockResolvedValue([
        {
          categoryId: catAlimentacaoId,
          parentId: null,
          spentEffectiveCents: 0,
          committedPendingCents: 8000,
          transactionCount: 1,
        },
      ]);

      overviewQueryRepository.getFuturePendingSnapshot.mockResolvedValue({
        pendingExpensesCents: 20000,
        pendingIncomeCents: 350000,
      });

      const result = await useCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        yearMonth: '2027-01',
        now,
      });

      expect(overviewQueryRepository.getFuturePendingSnapshot).toHaveBeenCalledWith({
        userId,
        monthStart: '2027-01-01',
        monthEnd: '2027-01-31',
      });
      expect(result.periodType).toBe(BudgetPeriodType.FUTURE);
      expect(result.calendar.dayOfMonth).toBe(0);
      expect(result.calendar.remainingDays).toBe(0);
      expect(result.items[0].dailyAllowanceCents).toBeNull();
      expect(result.summary).toEqual({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_FUTURE,
        totalBudgetedCents: 70000,
        unspentBudgetsCents: 62000,
        pendingExpensesCents: 20000,
        plannedOutflowCents: 82000,
        pendingIncomeCents: 350000,
        plannedBalanceCents: 268000,
      });
    });
  });

  describe('safe integer bounds (BigInt arithmetic)', () => {
    it('throws AggregateAmountOutOfRangeError when two independent top-level envelopes sum beyond Number.MAX_SAFE_INTEGER', async () => {
      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          limitCents: Number.MAX_SAFE_INTEGER,
          categoryDisplayName: 'Alimentação',
        }),
        buildRow({
          budgetId: 'b-lazer',
          categoryId: catLazerId,
          limitCents: Number.MAX_SAFE_INTEGER,
          categoryDisplayName: 'Lazer',
        }),
      ]);

      await expect(useCase.execute({ userId, timezone: 'America/Sao_Paulo', now })).rejects.toThrow(
        AggregateAmountOutOfRangeError,
      );
    });

    it('throws AggregateAmountOutOfRangeError on committedTotalCents overflow and safeToSpendCents underflow in CURRENT period', async () => {
      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          limitCents: Number.MAX_SAFE_INTEGER,
          categoryDisplayName: 'Alimentação',
        }),
      ]);

      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: 1000,
        reserveBalanceCents: 0,
        pendingExpensesCents: 1,
        pendingIncomeCents: 0,
      });

      await expect(useCase.execute({ userId, timezone: 'America/Sao_Paulo', now })).rejects.toThrow(
        AggregateAmountOutOfRangeError,
      );

      overviewQueryRepository.getOperationalCashSnapshot.mockResolvedValue({
        operationalBalanceCents: -1,
        reserveBalanceCents: 0,
        pendingExpensesCents: 0,
        pendingIncomeCents: 0,
      });

      await expect(useCase.execute({ userId, timezone: 'America/Sao_Paulo', now })).rejects.toThrow(
        AggregateAmountOutOfRangeError,
      );
    });

    it('throws AggregateAmountOutOfRangeError on PAST summary consumption overflow and keeps exact netVarianceCents near bounds', async () => {
      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          yearMonth: '2026-11',
          limitCents: 1000,
          categoryDisplayName: 'Alimentação',
        }),
        buildRow({
          budgetId: 'b-lazer',
          categoryId: catLazerId,
          yearMonth: '2026-11',
          limitCents: 1000,
          categoryDisplayName: 'Lazer',
        }),
      ]);

      overviewQueryRepository.listCategoryMonthlyConsumption.mockResolvedValue([
        {
          categoryId: catAlimentacaoId,
          parentId: null,
          spentEffectiveCents: 5_000_000_000_000_000,
          committedPendingCents: 0,
          transactionCount: 1,
        },
        {
          categoryId: catLazerId,
          parentId: null,
          spentEffectiveCents: 0,
          committedPendingCents: 5_000_000_000_000_000,
          transactionCount: 1,
        },
      ]);

      await expect(
        useCase.execute({
          userId,
          timezone: 'America/Sao_Paulo',
          yearMonth: '2026-11',
          now,
        }),
      ).rejects.toThrow(AggregateAmountOutOfRangeError);

      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          yearMonth: '2026-11',
          limitCents: 1,
          categoryDisplayName: 'Alimentação',
        }),
      ]);
      overviewQueryRepository.listCategoryMonthlyConsumption.mockResolvedValue([
        {
          categoryId: catAlimentacaoId,
          parentId: null,
          spentEffectiveCents: Number.MAX_SAFE_INTEGER,
          committedPendingCents: 0,
          transactionCount: 1,
        },
      ]);

      const exactPast = await useCase.execute({
        userId,
        timezone: 'America/Sao_Paulo',
        yearMonth: '2026-11',
        now,
      });
      expect(exactPast.summary).toMatchObject({
        object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_PAST,
        netVarianceCents: 1 - Number.MAX_SAFE_INTEGER,
      });
    });

    it('throws AggregateAmountOutOfRangeError on plannedOutflowCents overflow in FUTURE period', async () => {
      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          yearMonth: '2027-01',
          limitCents: Number.MAX_SAFE_INTEGER,
          categoryDisplayName: 'Alimentação',
        }),
      ]);
      overviewQueryRepository.getFuturePendingSnapshot.mockResolvedValue({
        pendingExpensesCents: 1,
        pendingIncomeCents: 0,
      });

      await expect(
        useCase.execute({
          userId,
          timezone: 'America/Sao_Paulo',
          yearMonth: '2027-01',
          now,
        }),
      ).rejects.toThrow(AggregateAmountOutOfRangeError);
    });

    it('throws AggregateAmountOutOfRangeError when subtree consumption aggregation overflows Number.MAX_SAFE_INTEGER', async () => {
      overviewQueryRepository.listBudgetsWithCategoriesByMonth.mockResolvedValue([
        buildRow({
          budgetId: 'b-alim',
          categoryId: catAlimentacaoId,
          limitCents: Number.MAX_SAFE_INTEGER,
          categoryDisplayName: 'Alimentação',
        }),
      ]);
      overviewQueryRepository.listCategoryMonthlyConsumption.mockResolvedValue([
        {
          categoryId: catAlimentacaoId,
          parentId: null,
          spentEffectiveCents: Number.MAX_SAFE_INTEGER,
          committedPendingCents: 0,
          transactionCount: 1,
        },
        {
          categoryId: catMercadoId,
          parentId: catAlimentacaoId,
          spentEffectiveCents: 1,
          committedPendingCents: 0,
          transactionCount: 1,
        },
      ]);

      await expect(useCase.execute({ userId, timezone: 'America/Sao_Paulo', now })).rejects.toThrow(
        AggregateAmountOutOfRangeError,
      );
    });
  });
});
