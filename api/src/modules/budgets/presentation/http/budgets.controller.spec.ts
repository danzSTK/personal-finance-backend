/* eslint-disable @typescript-eslint/unbound-method */
import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { CopyBudgetsUseCase } from '@/modules/budgets/application/use-cases/copy-budgets/copy-budgets.use-case';
import { CreateBudgetUseCase } from '@/modules/budgets/application/use-cases/create-budget/create-budget.use-case';
import { DeleteBudgetUseCase } from '@/modules/budgets/application/use-cases/delete-budget/delete-budget.use-case';
import { GetBudgetsOverviewUseCase } from '@/modules/budgets/application/use-cases/get-budgets-overview/get-budgets-overview.use-case';
import { UpdateBudgetUseCase } from '@/modules/budgets/application/use-cases/update-budget/update-budget.use-case';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { BudgetPeriodType } from '@/modules/budgets/domain/enums';
import { BudgetsController } from '@/modules/budgets/presentation/http/budgets.controller';
import { User } from '@/modules/users/domain/entities/user.entity';

describe('BudgetsController', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const budgetId = '22222222-2222-4222-a222-222222222222';
  const categoryId = '33333333-3333-4333-a333-333333333333';
  const currentUser = { id: userId, timezone: 'America/Sao_Paulo' } as User;

  let controller: BudgetsController;
  let getBudgetsOverviewUseCase: jest.Mocked<GetBudgetsOverviewUseCase>;
  let createBudgetUseCase: jest.Mocked<CreateBudgetUseCase>;
  let updateBudgetUseCase: jest.Mocked<UpdateBudgetUseCase>;
  let deleteBudgetUseCase: jest.Mocked<DeleteBudgetUseCase>;
  let copyBudgetsUseCase: jest.Mocked<CopyBudgetsUseCase>;

  const buildBudget = (limitCents = 50000): Budget =>
    Budget.reconstitute(
      {
        userId,
        categoryId,
        yearMonth: '2026-12',
        limitCents,
        createdAt: new Date('2026-12-01T12:00:00.000Z'),
        updatedAt: new Date('2026-12-01T12:00:00.000Z'),
      },
      budgetId,
    );

  beforeEach(() => {
    jest.clearAllMocks();

    getBudgetsOverviewUseCase = { execute: jest.fn() } as unknown as jest.Mocked<GetBudgetsOverviewUseCase>;
    createBudgetUseCase = { execute: jest.fn() } as unknown as jest.Mocked<CreateBudgetUseCase>;
    updateBudgetUseCase = { execute: jest.fn() } as unknown as jest.Mocked<UpdateBudgetUseCase>;
    deleteBudgetUseCase = { execute: jest.fn() } as unknown as jest.Mocked<DeleteBudgetUseCase>;
    copyBudgetsUseCase = { execute: jest.fn() } as unknown as jest.Mocked<CopyBudgetsUseCase>;

    controller = new BudgetsController(
      getBudgetsOverviewUseCase,
      createBudgetUseCase,
      updateBudgetUseCase,
      deleteBudgetUseCase,
      copyBudgetsUseCase,
    );
  });

  describe('getOverview', () => {
    it('forwards userId, user.timezone, and optional yearMonth to GetBudgetsOverviewUseCase', async () => {
      getBudgetsOverviewUseCase.execute.mockResolvedValue({
        object: RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW,
        yearMonth: '2026-12',
        periodType: BudgetPeriodType.CURRENT,
        calendar: {
          timezone: 'America/Sao_Paulo',
          referenceDate: '2026-12-03',
          daysInMonth: 31,
          dayOfMonth: 3,
          remainingDays: 29,
          timeElapsedRatio: 0.0968,
        },
        summary: {
          object: RESPONSE_OBJECT_TYPES.BUDGET_SUMMARY_CURRENT,
          operationalBalanceCents: 150000,
          reserveBalanceCents: 20000,
          totalBudgetedCents: 0,
          pendingExpensesCents: 0,
          unspentBudgetsCents: 0,
          committedTotalCents: 0,
          safeToSpendCents: 150000,
          pendingIncomeCents: 0,
          projectedSafeToSpendCents: 150000,
        },
        items: [],
      });

      const result = await controller.getOverview(currentUser, { yearMonth: '2026-12' });

      expect(getBudgetsOverviewUseCase.execute).toHaveBeenCalledWith({
        userId,
        timezone: 'America/Sao_Paulo',
        yearMonth: '2026-12',
      });
      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.BUDGET_OVERVIEW);
    });
  });

  describe('create', () => {
    it('forwards payload and returns BudgetResponseDto', async () => {
      createBudgetUseCase.execute.mockResolvedValue(buildBudget(50000));

      const result = await controller.create(currentUser, {
        categoryId,
        yearMonth: '2026-12',
        limitCents: 50000,
      });

      expect(createBudgetUseCase.execute).toHaveBeenCalledWith({
        userId,
        categoryId,
        yearMonth: '2026-12',
        limitCents: 50000,
      });
      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.BUDGET_ITEM);
      expect(result.id).toBe(budgetId);
      expect(result.limitCents).toBe(50000);
    });
  });

  describe('copy', () => {
    it('forwards sourceYearMonth and targetYearMonth and returns BudgetCopyResultResponseDto', async () => {
      copyBudgetsUseCase.execute.mockResolvedValue({
        object: RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT,
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
        copiedCount: 1,
        skippedCount: 0,
        skippedExistingCount: 0,
        skippedArchivedCount: 0,
        skippedConflictCount: 0,
        copied: [
          {
            id: budgetId,
            categoryId,
            categoryDisplayName: 'Alimentação',
            yearMonth: '2027-01',
            limitCents: 50000,
          },
        ],
        skipped: [],
      });

      const result = await controller.copy(currentUser, {
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
      });

      expect(copyBudgetsUseCase.execute).toHaveBeenCalledWith({
        userId,
        sourceYearMonth: '2026-12',
        targetYearMonth: '2027-01',
      });
      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.BUDGET_COPY_RESULT);
      expect(result.copiedCount).toBe(1);
    });
  });

  describe('update', () => {
    it('forwards budgetId and limitCents and returns BudgetResponseDto', async () => {
      updateBudgetUseCase.execute.mockResolvedValue(buildBudget(65000));

      const result = await controller.update(currentUser, budgetId, { limitCents: 65000 });

      expect(updateBudgetUseCase.execute).toHaveBeenCalledWith({
        userId,
        budgetId,
        limitCents: 65000,
      });
      expect(result.object).toBe(RESPONSE_OBJECT_TYPES.BUDGET_ITEM);
      expect(result.limitCents).toBe(65000);
    });
  });

  describe('delete', () => {
    it('forwards userId and budgetId to DeleteBudgetUseCase', async () => {
      deleteBudgetUseCase.execute.mockResolvedValue(undefined);

      await controller.delete(currentUser, budgetId);

      expect(deleteBudgetUseCase.execute).toHaveBeenCalledWith({ userId, budgetId });
    });
  });
});
