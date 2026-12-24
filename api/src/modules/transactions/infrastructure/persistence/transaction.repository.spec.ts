/* eslint-disable @typescript-eslint/unbound-method */
import { TRANSACTION_LIST_SORT_DATE_DESC } from '@/common/models/constants';
import { TransactionType } from '@/common/models/enums';
import { TransactionOrmEntity } from '@/modules/transactions/infrastructure/persistence/transaction-orm.entity';
import { TransactionRepository } from '@/modules/transactions/infrastructure/persistence/transaction.repository';
import { ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';

describe('TransactionRepository', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const parentCategoryId = '22222222-2222-4222-a222-222222222222';
  const subcategoryId = '33333333-3333-4333-a333-333333333333';

  let repository: TransactionRepository;
  let ormRepo: jest.Mocked<Repository<TransactionOrmEntity>>;

  const createMockQueryBuilder = <T extends ObjectLiteral>(
    overrides: Partial<Record<keyof SelectQueryBuilder<T>, jest.Mock>> = {},
  ): jest.Mocked<SelectQueryBuilder<T>> => {
    const qb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      setParameters: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      getRawOne: jest.fn().mockResolvedValue({}),
      ...overrides,
    };

    return qb as unknown as jest.Mocked<SelectQueryBuilder<T>>;
  };

  beforeEach(() => {
    jest.clearAllMocks();

    ormRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
      createQueryBuilder: jest.fn(),
    } as unknown as jest.Mocked<Repository<TransactionOrmEntity>>;

    repository = new TransactionRepository(ormRepo);
  });

  describe('list', () => {
    it('does not apply category filter when categoryIds is omitted or empty', async () => {
      const listQb = createMockQueryBuilder<TransactionOrmEntity>();
      const summaryQb = createMockQueryBuilder<TransactionOrmEntity>({
        getRawOne: jest.fn().mockResolvedValue({
          incomePendingCents: '0',
          incomeEffectiveCents: '0',
          expensePendingCents: '0',
          expenseEffectiveCents: '0',
        }),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(listQb).mockReturnValueOnce(summaryQb);

      await repository.list({
        userId,
        page: 1,
        limit: 20,
        sort: TRANSACTION_LIST_SORT_DATE_DESC,
      });

      for (const qb of [listQb, summaryQb]) {
        expect(qb.andWhere).not.toHaveBeenCalledWith('transaction.category_id = :categoryId', expect.anything());
        expect(qb.andWhere).not.toHaveBeenCalledWith('transaction.category_id IN (:...categoryIds)', expect.anything());
      }

      const emptyListQb = createMockQueryBuilder<TransactionOrmEntity>();
      const emptySummaryQb = createMockQueryBuilder<TransactionOrmEntity>({
        getRawOne: jest.fn().mockResolvedValue({
          incomePendingCents: '0',
          incomeEffectiveCents: '0',
          expensePendingCents: '0',
          expenseEffectiveCents: '0',
        }),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(emptyListQb).mockReturnValueOnce(emptySummaryQb);

      await repository.list({
        userId,
        categoryIds: [],
        page: 1,
        limit: 20,
        sort: TRANSACTION_LIST_SORT_DATE_DESC,
      });

      for (const qb of [emptyListQb, emptySummaryQb]) {
        expect(qb.andWhere).not.toHaveBeenCalledWith('transaction.category_id = :categoryId', expect.anything());
        expect(qb.andWhere).not.toHaveBeenCalledWith('transaction.category_id IN (:...categoryIds)', expect.anything());
      }
    });

    it('applies equality filter on category_id for a single categoryId in list and type summary queries', async () => {
      const listQb = createMockQueryBuilder<TransactionOrmEntity>();
      const typeSummaryQb = createMockQueryBuilder<TransactionOrmEntity>({
        getRawOne: jest.fn().mockResolvedValue({
          pendingCents: '0',
          effectiveCents: '0',
        }),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(listQb).mockReturnValueOnce(typeSummaryQb);

      await repository.list({
        userId,
        type: TransactionType.EXPENSE,
        categoryIds: [parentCategoryId],
        page: 1,
        limit: 20,
        sort: TRANSACTION_LIST_SORT_DATE_DESC,
      });

      for (const qb of [listQb, typeSummaryQb]) {
        expect(qb.andWhere).toHaveBeenCalledWith('transaction.category_id = :categoryId', {
          categoryId: parentCategoryId,
        });
        expect(qb.andWhere).not.toHaveBeenCalledWith('transaction.category_id IN (:...categoryIds)', expect.anything());
      }
    });

    it('applies IN filter on category_id for multiple categoryIds in list and grouped summary queries', async () => {
      const listQb = createMockQueryBuilder<TransactionOrmEntity>();
      const groupedSummaryQb = createMockQueryBuilder<TransactionOrmEntity>({
        getRawOne: jest.fn().mockResolvedValue({
          incomePendingCents: '0',
          incomeEffectiveCents: '0',
          expensePendingCents: '0',
          expenseEffectiveCents: '0',
        }),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(listQb).mockReturnValueOnce(groupedSummaryQb);

      await repository.list({
        userId,
        categoryIds: [parentCategoryId, subcategoryId],
        page: 1,
        limit: 20,
        sort: TRANSACTION_LIST_SORT_DATE_DESC,
      });

      for (const qb of [listQb, groupedSummaryQb]) {
        expect(qb.andWhere).toHaveBeenCalledWith('transaction.category_id IN (:...categoryIds)', {
          categoryIds: [parentCategoryId, subcategoryId],
        });
        expect(qb.andWhere).not.toHaveBeenCalledWith('transaction.category_id = :categoryId', expect.anything());
      }
    });

    it('applies IN filter on category_id for multiple categoryIds in type summary query', async () => {
      const listQb = createMockQueryBuilder<TransactionOrmEntity>();
      const typeSummaryQb = createMockQueryBuilder<TransactionOrmEntity>({
        getRawOne: jest.fn().mockResolvedValue({
          pendingCents: '100',
          effectiveCents: '200',
        }),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(listQb).mockReturnValueOnce(typeSummaryQb);

      const output = await repository.list({
        userId,
        type: TransactionType.EXPENSE,
        categoryIds: [parentCategoryId, subcategoryId],
        page: 1,
        limit: 20,
        sort: TRANSACTION_LIST_SORT_DATE_DESC,
      });

      expect(listQb.andWhere).toHaveBeenCalledWith('transaction.category_id IN (:...categoryIds)', {
        categoryIds: [parentCategoryId, subcategoryId],
      });
      expect(typeSummaryQb.andWhere).toHaveBeenCalledWith('transaction.category_id IN (:...categoryIds)', {
        categoryIds: [parentCategoryId, subcategoryId],
      });
      expect(output.summary).toEqual({
        pendingCents: 100,
        effectiveCents: 200,
        totalCents: 300,
      });
    });

    it('applies the escaped description search to the page and summary queries', async () => {
      const listQb = createMockQueryBuilder<TransactionOrmEntity>();
      const typeSummaryQb = createMockQueryBuilder<TransactionOrmEntity>({
        getRawOne: jest.fn().mockResolvedValue({ pendingCents: '0', effectiveCents: '0' }),
      });
      ormRepo.createQueryBuilder.mockReturnValueOnce(listQb).mockReturnValueOnce(typeSummaryQb);

      await repository.list({
        userId,
        type: TransactionType.EXPENSE,
        search: '50%_\\',
        page: 1,
        limit: 20,
        sort: TRANSACTION_LIST_SORT_DATE_DESC,
      });

      for (const qb of [listQb, typeSummaryQb]) {
        expect(qb.andWhere).toHaveBeenCalledWith(`transaction.description ILIKE :searchPattern ESCAPE '\\'`, {
          searchPattern: '%50\\%\\_\\\\%',
        });
      }
    });

    it('does not apply the description search when search is omitted', async () => {
      const listQb = createMockQueryBuilder<TransactionOrmEntity>();
      const summaryQb = createMockQueryBuilder<TransactionOrmEntity>();
      ormRepo.createQueryBuilder.mockReturnValueOnce(listQb).mockReturnValueOnce(summaryQb);

      await repository.list({ userId, page: 1, limit: 20, sort: TRANSACTION_LIST_SORT_DATE_DESC });

      for (const qb of [listQb, summaryQb]) {
        expect(qb.andWhere).not.toHaveBeenCalledWith(expect.stringContaining('description'), expect.anything());
      }
    });
  });
});
