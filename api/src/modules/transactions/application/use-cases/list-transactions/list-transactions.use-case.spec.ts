import { TRANSACTION_LIST_DEFAULT_LIMIT, TRANSACTION_LIST_DEFAULT_PAGE } from '@/common/models/constants';
import { TransactionDirection, TransactionStatus, TransactionType } from '@/common/models/enums';
import { DateOnlyString } from '@/common/utils/date-only';
import { CategoryHierarchyQueryPort } from '@/modules/categories/application/ports';
import { FiscalNoteTransactionLifecyclePort } from '@/modules/fiscal-notes/application/ports';
import { Transaction } from '@/modules/transactions/domain/entities/transaction.entity';
import { ITransactionAttachmentRepository } from '@/modules/transactions/domain/repositories/transaction-attachment.repository.interface';
import { ITransactionRepository } from '@/modules/transactions/domain/repositories/transaction.repository.interface';
import { Test, TestingModule } from '@nestjs/testing';
import { ListTransactionsUseCase } from './list-transactions.use-case';

describe('ListTransactionsUseCase', () => {
  const userId = '5e37b15e-4f8e-494f-a5cd-31f53e773a74';
  const accountId = 'a6e1a79f-6fbd-441d-93b7-458de6cf1f35';
  const categoryId = '4d8d1ac9-6ce7-4d51-8899-6e9dfd430952';
  const subcategoryIdA = '6f9f3b7d-881e-41bd-9cde-27f7e10f30f2';
  const subcategoryIdB = '7f9f3b7d-881e-41bd-9cde-27f7e10f30f3';

  let useCase: ListTransactionsUseCase;
  let transactionRepository: jest.Mocked<Pick<ITransactionRepository, 'list'>>;
  let attachmentRepository: jest.Mocked<Pick<ITransactionAttachmentRepository, 'countActiveByTransactionIds'>>;
  let fiscalNoteLifecyclePort: jest.Mocked<Pick<FiscalNoteTransactionLifecyclePort, 'findActiveTransactionIds'>>;
  let categoryHierarchyQueryPort: jest.Mocked<Pick<CategoryHierarchyQueryPort, 'findSubcategoryIdsByParentId'>>;

  const emptySummaryResult = {
    items: [],
    total: 0,
    summary: {
      pendingCents: 0,
      effectiveCents: 0,
      totalCents: 0,
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    transactionRepository = {
      list: jest.fn(),
    };

    attachmentRepository = {
      countActiveByTransactionIds: jest.fn().mockResolvedValue(new Map()),
    };

    fiscalNoteLifecyclePort = {
      findActiveTransactionIds: jest.fn().mockResolvedValue(new Set()),
    };

    categoryHierarchyQueryPort = {
      findSubcategoryIdsByParentId: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListTransactionsUseCase,
        {
          provide: ITransactionRepository,
          useValue: transactionRepository,
        },
        {
          provide: ITransactionAttachmentRepository,
          useValue: attachmentRepository,
        },
        {
          provide: FiscalNoteTransactionLifecyclePort,
          useValue: fiscalNoteLifecyclePort,
        },
        {
          provide: CategoryHierarchyQueryPort,
          useValue: categoryHierarchyQueryPort,
        },
      ],
    }).compile();

    useCase = module.get(ListTransactionsUseCase);
  });

  describe('execute', () => {
    it('uses default pagination and sort and returns summary', async () => {
      const transaction = createTransaction();
      transactionRepository.list.mockResolvedValue({
        items: [transaction],
        total: 21,
        summary: {
          income: {
            pendingCents: 120000,
            effectiveCents: 300000,
            totalCents: 420000,
          },
          expense: {
            pendingCents: 80000,
            effectiveCents: 150000,
            totalCents: 230000,
          },
          balance: {
            pendingDeltaCents: 40000,
            effectiveDeltaCents: 150000,
            expectedBalanceCents: 190000,
          },
        },
      });

      const output = await useCase.execute({ userId });

      expect(categoryHierarchyQueryPort.findSubcategoryIdsByParentId).not.toHaveBeenCalled();
      expect(transactionRepository.list).toHaveBeenCalledWith({
        userId,
        status: undefined,
        type: undefined,
        accountId: undefined,
        categoryIds: undefined,
        dateFrom: undefined,
        dateTo: undefined,
        page: TRANSACTION_LIST_DEFAULT_PAGE,
        limit: TRANSACTION_LIST_DEFAULT_LIMIT,
        sort: 'date:desc',
      });
      expect(output).toEqual({
        items: [transaction],
        total: 21,
        page: 1,
        limit: 20,
        totalPages: 2,
        hasNextPage: true,
        hasPreviousPage: false,
        summary: {
          income: {
            pendingCents: 120000,
            effectiveCents: 300000,
            totalCents: 420000,
          },
          expense: {
            pendingCents: 80000,
            effectiveCents: 150000,
            totalCents: 230000,
          },
          balance: {
            pendingDeltaCents: 40000,
            effectiveDeltaCents: 150000,
            expectedBalanceCents: 190000,
          },
        },
      });
    });

    it('populates attachmentsCount and hasFiscalNote in batch on returned transaction items', async () => {
      const txWithNote = createTransaction('2f9f2b7d-881e-41bd-9cde-27f7e10f30f0');
      const txWithoutNote = createTransaction('3f9f2b7d-881e-41bd-9cde-27f7e10f30f1');
      transactionRepository.list.mockResolvedValue({
        items: [txWithNote, txWithoutNote],
        total: 2,
        summary: {
          pendingCents: 0,
          effectiveCents: 1000,
          totalCents: 1000,
        },
      });
      attachmentRepository.countActiveByTransactionIds.mockResolvedValue(new Map([[txWithNote.id, 2]]));
      fiscalNoteLifecyclePort.findActiveTransactionIds.mockResolvedValue(new Set([txWithNote.id]));

      const output = await useCase.execute({ userId, page: 1, limit: 10 });

      expect(attachmentRepository.countActiveByTransactionIds).toHaveBeenCalledWith([txWithNote.id, txWithoutNote.id]);
      expect(fiscalNoteLifecyclePort.findActiveTransactionIds).toHaveBeenCalledWith([txWithNote.id, txWithoutNote.id]);
      expect(output.items[0].attachmentsCount).toBe(2);
      expect(output.items[0].hasFiscalNote).toBe(true);
      expect(output.items[1].attachmentsCount).toBe(0);
      expect(output.items[1].hasFiscalNote).toBe(false);
    });

    it('passes filters, pagination and explicit sort to the repository', async () => {
      transactionRepository.list.mockResolvedValue(emptySummaryResult);

      await useCase.execute({
        userId,
        status: TransactionStatus.PENDING,
        type: TransactionType.EXPENSE,
        accountId,
        categoryId,
        dateFrom: '2026-06-01' as DateOnlyString,
        dateTo: '2026-06-30' as DateOnlyString,
        search: 'mercado',
        page: 3,
        limit: 10,
        sort: 'date:asc',
      });

      expect(categoryHierarchyQueryPort.findSubcategoryIdsByParentId).toHaveBeenCalledWith(categoryId, userId);
      expect(transactionRepository.list).toHaveBeenCalledWith({
        userId,
        status: TransactionStatus.PENDING,
        type: TransactionType.EXPENSE,
        accountId,
        categoryIds: [categoryId],
        dateFrom: '2026-06-01',
        dateTo: '2026-06-30',
        search: 'mercado',
        page: 3,
        limit: 10,
        sort: 'date:asc',
      });
    });

    describe('hierarchical categoryId resolution', () => {
      it('ignores includeSubcategories and does not query CategoryHierarchyQueryPort when categoryId is omitted', async () => {
        transactionRepository.list.mockResolvedValue(emptySummaryResult);

        await useCase.execute({ userId, includeSubcategories: true });
        await useCase.execute({ userId, includeSubcategories: false });

        expect(categoryHierarchyQueryPort.findSubcategoryIdsByParentId).not.toHaveBeenCalled();
        expect(transactionRepository.list).toHaveBeenNthCalledWith(
          1,
          expect.objectContaining({ categoryIds: undefined }),
        );
        expect(transactionRepository.list).toHaveBeenNthCalledWith(
          2,
          expect.objectContaining({ categoryIds: undefined }),
        );
      });

      it('expands categoryId with all subcategories by default when includeSubcategories is omitted', async () => {
        transactionRepository.list.mockResolvedValue(emptySummaryResult);
        categoryHierarchyQueryPort.findSubcategoryIdsByParentId.mockResolvedValue([subcategoryIdA, subcategoryIdB]);

        await useCase.execute({ userId, categoryId });

        expect(categoryHierarchyQueryPort.findSubcategoryIdsByParentId).toHaveBeenCalledWith(categoryId, userId);
        expect(transactionRepository.list).toHaveBeenCalledWith(
          expect.objectContaining({
            categoryIds: [categoryId, subcategoryIdA, subcategoryIdB],
          }),
        );
      });

      it('expands and deduplicates categoryId with subcategories when includeSubcategories is true', async () => {
        transactionRepository.list.mockResolvedValue(emptySummaryResult);
        categoryHierarchyQueryPort.findSubcategoryIdsByParentId.mockResolvedValue([
          subcategoryIdA,
          categoryId,
          subcategoryIdB,
          subcategoryIdA,
        ]);

        await useCase.execute({ userId, categoryId, includeSubcategories: true });

        expect(categoryHierarchyQueryPort.findSubcategoryIdsByParentId).toHaveBeenCalledWith(categoryId, userId);
        expect(transactionRepository.list).toHaveBeenCalledWith(
          expect.objectContaining({
            categoryIds: [categoryId, subcategoryIdA, subcategoryIdB],
          }),
        );
      });

      it('passes only [categoryId] when categoryId is a subcategory (no children)', async () => {
        transactionRepository.list.mockResolvedValue(emptySummaryResult);
        categoryHierarchyQueryPort.findSubcategoryIdsByParentId.mockResolvedValue([]);

        await useCase.execute({ userId, categoryId: subcategoryIdA });

        expect(categoryHierarchyQueryPort.findSubcategoryIdsByParentId).toHaveBeenCalledWith(subcategoryIdA, userId);
        expect(transactionRepository.list).toHaveBeenCalledWith(
          expect.objectContaining({
            categoryIds: [subcategoryIdA],
          }),
        );
      });

      it('does not query CategoryHierarchyQueryPort and passes only [categoryId] when includeSubcategories is false', async () => {
        transactionRepository.list.mockResolvedValue(emptySummaryResult);

        await useCase.execute({ userId, categoryId, includeSubcategories: false });

        expect(categoryHierarchyQueryPort.findSubcategoryIdsByParentId).not.toHaveBeenCalled();
        expect(transactionRepository.list).toHaveBeenCalledWith(
          expect.objectContaining({
            categoryIds: [categoryId],
          }),
        );
      });
    });
  });

  function createTransaction(id = '2f9f2b7d-881e-41bd-9cde-27f7e10f30f0'): Transaction {
    const now = new Date('2026-06-23T12:00:00.000Z');

    return Transaction.create(
      {
        userId,
        accountId,
        destinationAccountId: null,
        categoryId,
        type: TransactionType.ADJUSTMENT,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 12000,
        date: '2026-06-23' as DateOnlyString,
        effectiveAt: now,
        description: 'Correção de saldo',
        direction: TransactionDirection.INCREASE,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      },
      id,
    );
  }
});
