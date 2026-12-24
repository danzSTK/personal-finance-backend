/* eslint-disable @typescript-eslint/unbound-method */
import { RESPONSE_OBJECT_TYPES, TRANSACTION_LIST_SORT_DATE_DESC } from '@/common/models/constants';
import { TransactionStatus, TransactionType } from '@/common/models/enums';
import { DateOnlyString } from '@/common/utils/date-only';
import { ConfirmTransactionUseCase } from '@/modules/transactions/application/use-cases/confirm-transaction/confirm-transaction.use-case';
import { CreateBalanceAdjustmentUseCase } from '@/modules/transactions/application/use-cases/create-balance-adjustment/create-balance-adjustment.use-case';
import { CreateTransactionUseCase } from '@/modules/transactions/application/use-cases/create-transaction/create-transaction.use-case';
import { DeleteTransactionUseCase } from '@/modules/transactions/application/use-cases/delete-transaction/delete-transaction.use-case';
import { GetTransactionUseCase } from '@/modules/transactions/application/use-cases/get-transaction/get-transaction.use-case';
import { ListTransactionsUseCase } from '@/modules/transactions/application/use-cases/list-transactions/list-transactions.use-case';
import { UpdateTransactionUseCase } from '@/modules/transactions/application/use-cases/update-transaction/update-transaction.use-case';
import { TransactionsController } from '@/modules/transactions/presentation/http/transactions.controller';
import { User } from '@/modules/users/domain/entities/user.entity';

describe('TransactionsController', () => {
  const user = { id: '11111111-1111-4111-a111-111111111111' } as unknown as User;
  const accountId = '22222222-2222-4222-a222-222222222222';
  const categoryId = '33333333-3333-4333-a333-333333333333';

  let controller: TransactionsController;
  let createTransactionUseCase: jest.Mocked<CreateTransactionUseCase>;
  let createBalanceAdjustmentUseCase: jest.Mocked<CreateBalanceAdjustmentUseCase>;
  let listTransactionsUseCase: jest.Mocked<ListTransactionsUseCase>;
  let getTransactionUseCase: jest.Mocked<GetTransactionUseCase>;
  let updateTransactionUseCase: jest.Mocked<UpdateTransactionUseCase>;
  let confirmTransactionUseCase: jest.Mocked<ConfirmTransactionUseCase>;
  let deleteTransactionUseCase: jest.Mocked<DeleteTransactionUseCase>;

  beforeEach(() => {
    jest.clearAllMocks();

    createTransactionUseCase = { execute: jest.fn() } as unknown as jest.Mocked<CreateTransactionUseCase>;
    createBalanceAdjustmentUseCase = { execute: jest.fn() } as unknown as jest.Mocked<CreateBalanceAdjustmentUseCase>;
    listTransactionsUseCase = { execute: jest.fn() } as unknown as jest.Mocked<ListTransactionsUseCase>;
    getTransactionUseCase = { execute: jest.fn() } as unknown as jest.Mocked<GetTransactionUseCase>;
    updateTransactionUseCase = { execute: jest.fn() } as unknown as jest.Mocked<UpdateTransactionUseCase>;
    confirmTransactionUseCase = { execute: jest.fn() } as unknown as jest.Mocked<ConfirmTransactionUseCase>;
    deleteTransactionUseCase = { execute: jest.fn() } as unknown as jest.Mocked<DeleteTransactionUseCase>;

    controller = new TransactionsController(
      createTransactionUseCase,
      createBalanceAdjustmentUseCase,
      listTransactionsUseCase,
      getTransactionUseCase,
      updateTransactionUseCase,
      confirmTransactionUseCase,
      deleteTransactionUseCase,
    );
  });

  describe('list', () => {
    it('forwards all query filters including includeSubcategories to ListTransactionsUseCase', async () => {
      listTransactionsUseCase.execute.mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
        summary: {
          pendingCents: 0,
          effectiveCents: 0,
          totalCents: 0,
        },
      });

      const response = await controller.list(user, {
        status: TransactionStatus.EFFECTIVE,
        type: TransactionType.EXPENSE,
        accountId,
        categoryId,
        includeSubcategories: false,
        dateFrom: '2026-06-01' as DateOnlyString,
        dateTo: '2026-06-30' as DateOnlyString,
        search: 'mercado',
        page: 1,
        limit: 20,
        sort: TRANSACTION_LIST_SORT_DATE_DESC,
      });

      expect(listTransactionsUseCase.execute).toHaveBeenCalledWith({
        userId: user.id,
        status: TransactionStatus.EFFECTIVE,
        type: TransactionType.EXPENSE,
        accountId,
        categoryId,
        includeSubcategories: false,
        dateFrom: '2026-06-01',
        dateTo: '2026-06-30',
        search: 'mercado',
        page: 1,
        limit: 20,
        sort: TRANSACTION_LIST_SORT_DATE_DESC,
      });
      expect(response.object).toBe(RESPONSE_OBJECT_TYPES.TRANSACTION_LIST);
      expect(response.summary.object).toBe(RESPONSE_OBJECT_TYPES.TRANSACTION_SUMMARY_TYPE);
    });

    it('forwards includeSubcategories=undefined when omitted', async () => {
      listTransactionsUseCase.execute.mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
        summary: {
          income: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
          expense: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
          balance: { pendingDeltaCents: 0, effectiveDeltaCents: 0, expectedBalanceCents: 0 },
        },
      });

      const response = await controller.list(user, { categoryId });

      expect(listTransactionsUseCase.execute).toHaveBeenCalledWith({
        userId: user.id,
        status: undefined,
        type: undefined,
        accountId: undefined,
        categoryId,
        includeSubcategories: undefined,
        dateFrom: undefined,
        dateTo: undefined,
        search: undefined,
        page: undefined,
        limit: undefined,
        sort: undefined,
      });
      expect(response.summary.object).toBe(RESPONSE_OBJECT_TYPES.TRANSACTION_SUMMARY_OVERVIEW);
    });
  });
});
