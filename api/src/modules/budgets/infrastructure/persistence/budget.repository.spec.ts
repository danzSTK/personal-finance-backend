/* eslint-disable @typescript-eslint/unbound-method */
import { Budget } from '@/modules/budgets/domain/entities/budget.entity';
import { BudgetRepository } from '@/modules/budgets/infrastructure/persistence/budget.repository';
import { BudgetOrmEntity } from '@/modules/budgets/infrastructure/persistence/model/budget-orm.entity';
import { EntityManager, In, Repository, SelectQueryBuilder } from 'typeorm';

describe('BudgetRepository', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const budgetId1 = '22222222-2222-4222-a222-222222222222';
  const budgetId2 = '33333333-3333-4333-a333-333333333333';
  const categoryId1 = '44444444-4444-4444-a444-444444444444';
  const categoryId2 = '55555555-5555-4555-a555-555555555555';
  const parentCategoryId = '66666666-6666-4666-a666-666666666666';

  let repository: BudgetRepository;
  let ormRepo: jest.Mocked<Repository<BudgetOrmEntity>>;
  let manager: jest.Mocked<EntityManager>;

  const createOrmEntity = (overrides: Partial<BudgetOrmEntity> = {}): BudgetOrmEntity => {
    const now = new Date('2026-12-01T12:00:00.000Z');
    return Object.assign(new BudgetOrmEntity(), {
      id: budgetId1,
      user_id: userId,
      category_id: categoryId1,
      year_month: '2026-12',
      limit_cents: '50000',
      created_at: now,
      updated_at: now,
      ...overrides,
    });
  };

  const createMockQueryBuilder = (
    rawResult: { totalCents: string } | undefined = { totalCents: '0' },
  ): jest.Mocked<SelectQueryBuilder<BudgetOrmEntity>> => {
    const qb = {
      select: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue(rawResult),
    };

    return qb as unknown as jest.Mocked<SelectQueryBuilder<BudgetOrmEntity>>;
  };

  beforeEach(() => {
    jest.clearAllMocks();

    ormRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
      createQueryBuilder: jest.fn(),
    } as unknown as jest.Mocked<Repository<BudgetOrmEntity>>;

    manager = {
      getRepository: jest.fn().mockReturnValue(ormRepo),
    } as unknown as jest.Mocked<EntityManager>;

    repository = new BudgetRepository(ormRepo);
  });

  describe('findByIdAndUserId', () => {
    it('returns mapped domain entity when found', async () => {
      ormRepo.findOne.mockResolvedValue(createOrmEntity());

      const result = await repository.findByIdAndUserId(budgetId1, userId);

      expect(ormRepo.findOne).toHaveBeenCalledWith({
        where: { id: budgetId1, user_id: userId },
      });
      expect(result?.id).toBe(budgetId1);
      expect(result?.limitCents).toBe(50000);
    });

    it('returns null when not found', async () => {
      ormRepo.findOne.mockResolvedValue(null);

      const result = await repository.findByIdAndUserId(budgetId1, userId);

      expect(result).toBeNull();
    });
  });

  describe('findByIdAndUserIdForUpdate', () => {
    it('queries with pessimistic_write lock using transaction manager', async () => {
      ormRepo.findOne.mockResolvedValue(createOrmEntity());

      const result = await repository.findByIdAndUserIdForUpdate(budgetId1, userId, { manager });

      expect(manager.getRepository).toHaveBeenCalledWith(BudgetOrmEntity);
      expect(ormRepo.findOne).toHaveBeenCalledWith({
        where: { id: budgetId1, user_id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      expect(result?.id).toBe(budgetId1);
    });
  });

  describe('findByUserCategoryAndMonth', () => {
    it('queries by userId, categoryId, and yearMonth', async () => {
      ormRepo.findOne.mockResolvedValue(createOrmEntity());

      const result = await repository.findByUserCategoryAndMonth(userId, categoryId1, '2026-12');

      expect(ormRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: userId, category_id: categoryId1, year_month: '2026-12' },
      });
      expect(result?.categoryId).toBe(categoryId1);
    });
  });

  describe('listByUserAndMonth', () => {
    it('lists budgets ordered by category_id ascending', async () => {
      ormRepo.find.mockResolvedValue([
        createOrmEntity({ id: budgetId1, category_id: categoryId1 }),
        createOrmEntity({ id: budgetId2, category_id: categoryId2, limit_cents: '30000' }),
      ]);

      const result = await repository.listByUserAndMonth(userId, '2026-12', { manager });

      expect(manager.getRepository).toHaveBeenCalledWith(BudgetOrmEntity);
      expect(ormRepo.find).toHaveBeenCalledWith({
        where: { user_id: userId, year_month: '2026-12' },
        order: { category_id: 'ASC' },
      });
      expect(result).toHaveLength(2);
      expect(result[1].limitCents).toBe(30000);
    });
  });

  describe('sumChildrenLimitsByParentAndMonth', () => {
    it('sums children limits and excludes optional budget id when provided', async () => {
      const qb = createMockQueryBuilder({ totalCents: '45000' });
      ormRepo.createQueryBuilder.mockReturnValue(qb);

      const sum = await repository.sumChildrenLimitsByParentAndMonth(userId, parentCategoryId, '2026-12', budgetId1, {
        manager,
      });

      expect(sum).toBe(45000);
      expect(qb.andWhere).toHaveBeenCalledWith('budget.id <> :excludeBudgetId', { excludeBudgetId: budgetId1 });
    });

    it('returns 0 when no children budgets exist', async () => {
      const qb = createMockQueryBuilder(undefined);
      ormRepo.createQueryBuilder.mockReturnValue(qb);

      const sum = await repository.sumChildrenLimitsByParentAndMonth(userId, parentCategoryId, '2026-12');

      expect(sum).toBe(0);
    });
  });

  describe('findParentLimitByChildCategoryAndMonth', () => {
    it('returns parent limitCents when parent has a budget in the month', async () => {
      ormRepo.findOne.mockResolvedValue(createOrmEntity({ category_id: parentCategoryId, limit_cents: '90000' }));

      const limit = await repository.findParentLimitByChildCategoryAndMonth(userId, parentCategoryId, '2026-12');

      expect(ormRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: userId, category_id: parentCategoryId, year_month: '2026-12' },
      });
      expect(limit).toBe(90000);
    });

    it('returns null when parent has no budget in the month', async () => {
      ormRepo.findOne.mockResolvedValue(null);

      const limit = await repository.findParentLimitByChildCategoryAndMonth(userId, parentCategoryId, '2026-12');

      expect(limit).toBeNull();
    });
  });

  describe('save', () => {
    it('saves ORM payload and reloads persisted budget', async () => {
      const domain = Budget.create(
        {
          userId,
          categoryId: categoryId1,
          yearMonth: '2026-12',
          limitCents: 50000,
        },
        budgetId1,
      );
      ormRepo.findOne.mockResolvedValue(createOrmEntity());

      const saved = await repository.save(domain, { manager });

      expect(ormRepo.save).toHaveBeenCalledTimes(1);
      expect(ormRepo.findOne).toHaveBeenCalledWith({ where: { id: budgetId1 } });
      expect(saved.id).toBe(budgetId1);
      expect(saved.limitCents).toBe(50000);
    });
  });

  describe('saveMany', () => {
    it('returns empty array when input is empty', async () => {
      const result = await repository.saveMany([]);

      expect(result).toEqual([]);
      expect(ormRepo.save).not.toHaveBeenCalled();
    });

    it('saves multiple budgets and returns them in input order', async () => {
      const b1 = Budget.create({ userId, categoryId: categoryId1, yearMonth: '2026-12', limitCents: 50000 }, budgetId1);
      const b2 = Budget.create({ userId, categoryId: categoryId2, yearMonth: '2026-12', limitCents: 30000 }, budgetId2);

      ormRepo.find.mockResolvedValue([
        createOrmEntity({ id: budgetId2, category_id: categoryId2, limit_cents: '30000' }),
        createOrmEntity({ id: budgetId1, category_id: categoryId1, limit_cents: '50000' }),
      ]);

      const result = await repository.saveMany([b1, b2], { manager });

      expect(ormRepo.save).toHaveBeenCalledTimes(1);
      expect(ormRepo.find).toHaveBeenCalledWith({ where: { id: In([budgetId1, budgetId2]) } });
      expect(result.map(item => item.id)).toEqual([budgetId1, budgetId2]);
    });
  });

  describe('delete', () => {
    it('deletes by id and user_id', async () => {
      await repository.delete(budgetId1, userId, { manager });

      expect(ormRepo.delete).toHaveBeenCalledWith({ id: budgetId1, user_id: userId });
    });
  });
});
