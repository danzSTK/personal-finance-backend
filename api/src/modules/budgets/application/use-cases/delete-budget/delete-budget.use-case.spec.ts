/* eslint-disable @typescript-eslint/unbound-method */
import { BudgetNotFoundError } from '@/modules/budgets/application/errors';
import { DeleteBudgetUseCase } from '@/modules/budgets/application/use-cases/delete-budget/delete-budget.use-case';
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { IBudgetRepository } from '@/modules/budgets/domain/repositories';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

describe('DeleteBudgetUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const budgetId = '22222222-2222-4222-a222-222222222222';
  const categoryId = '33333333-3333-4333-a333-333333333333';
  const manager = {} as EntityManager;

  let useCase: DeleteBudgetUseCase;
  let budgetRepository: jest.Mocked<IBudgetRepository>;

  beforeEach(async () => {
    jest.clearAllMocks();

    budgetRepository = {
      findByIdAndUserId: jest.fn(),
      findByIdAndUserIdForUpdate: jest.fn(),
      findByUserCategoryAndMonth: jest.fn(),
      listByUserAndMonth: jest.fn(),
      sumChildrenLimitsByParentAndMonth: jest.fn(),
      findParentLimitByChildCategoryAndMonth: jest.fn(),
      save: jest.fn(),
      saveMany: jest.fn(),
      delete: jest.fn().mockResolvedValue(undefined),
    };

    const dataSource = {
      transaction: jest.fn(
        async <T>(callback: (txManager: EntityManager) => Promise<T>): Promise<T> => callback(manager),
      ),
    } as unknown as DataSource;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeleteBudgetUseCase,
        { provide: IBudgetRepository, useValue: budgetRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();

    useCase = module.get(DeleteBudgetUseCase);
  });

  describe('execute', () => {
    it('locks budget FOR UPDATE and deletes regardless of period or category archive state', async () => {
      const pastBudget = Budget.reconstitute(
        {
          userId,
          categoryId,
          yearMonth: '2020-01',
          limitCents: 30000,
          createdAt: new Date('2020-01-01T00:00:00.000Z'),
          updatedAt: new Date('2020-01-01T00:00:00.000Z'),
        },
        budgetId,
      );
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(pastBudget);

      await useCase.execute({ userId, budgetId });

      expect(budgetRepository.findByIdAndUserIdForUpdate).toHaveBeenCalledWith(budgetId, userId, { manager });
      expect(budgetRepository.delete).toHaveBeenCalledWith(budgetId, userId, { manager });
    });

    it('throws BudgetNotFoundError when budget does not exist or belongs to another user', async () => {
      budgetRepository.findByIdAndUserIdForUpdate.mockResolvedValue(null);

      await expect(useCase.execute({ userId, budgetId })).rejects.toThrow(BudgetNotFoundError);
      expect(budgetRepository.delete).not.toHaveBeenCalled();
    });
  });
});
