/* eslint-disable @typescript-eslint/unbound-method */
import { TransactionType } from '@/common/models/enums';
import { AccountBalanceLockPort } from '@/modules/accounts/application/ports/account-balance-lock.port';
import { FiscalNoteTransactionLifecyclePort } from '@/modules/fiscal-notes/application/ports';
import {
  AccountAmountLimitExceededError,
  TransactionAlreadyEffectiveError,
  TransactionNotFoundError,
} from '@/modules/transactions/application/errors';
import { AccountVolumeLimitService } from '@/modules/transactions/application/services/account-volume-limit.service';
import { TransactionReferenceValidator } from '@/modules/transactions/application/services/transaction-reference-validator.service';
import { ConfirmTransactionUseCase } from '@/modules/transactions/application/use-cases/confirm-transaction/confirm-transaction.use-case';
import { Transaction } from '@/modules/transactions/domain/entities/transaction.entity';
import { ITransactionRepository } from '@/modules/transactions/domain/repositories/transaction.repository.interface';
import { DataSource, EntityManager } from 'typeorm';

describe('ConfirmTransactionUseCase', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const transactionId = '22222222-2222-4222-a222-222222222222';
  const accountId = '33333333-3333-4333-a333-333333333333';
  const destinationAccountId = '44444444-4444-4444-a444-444444444444';
  const categoryId = '55555555-5555-4555-a555-555555555555';
  const technicalCategoryId = '66666666-6666-4666-a666-666666666666';

  let useCase: ConfirmTransactionUseCase;
  let dataSource: jest.Mocked<DataSource>;
  let manager: jest.Mocked<EntityManager>;
  let transactionRepository: jest.Mocked<ITransactionRepository>;
  let accountBalanceLockPort: jest.Mocked<AccountBalanceLockPort>;
  let referenceValidator: jest.Mocked<TransactionReferenceValidator>;
  let fiscalNoteLifecyclePort: jest.Mocked<FiscalNoteTransactionLifecyclePort>;
  let accountVolumeLimitService: jest.Mocked<AccountVolumeLimitService>;

  const createMockTransaction = (overrides?: {
    type?: TransactionType;
    isEffective?: boolean;
    destinationAccountId?: string;
  }) =>
    ({
      id: transactionId,
      userId,
      accountId,
      destinationAccountId: overrides?.destinationAccountId ?? null,
      categoryId,
      type: overrides?.type ?? TransactionType.EXPENSE,
      isEffective: overrides?.isEffective ?? false,
      confirm: jest.fn(),
      setHasFiscalNote: jest.fn(),
    }) as unknown as Transaction;

  beforeEach(() => {
    jest.clearAllMocks();
    manager = {} as unknown as jest.Mocked<EntityManager>;

    dataSource = {
      transaction: jest.fn().mockImplementation(async (cb: (m: EntityManager) => Promise<unknown>) => cb(manager)),
    } as unknown as jest.Mocked<DataSource>;

    transactionRepository = {
      findByIdAndUserId: jest.fn(),
      findByIdAndUserIdForUpdate: jest.fn(),
      list: jest.fn(),
      save: jest.fn().mockImplementation(tx => Promise.resolve(tx)),
    } as unknown as jest.Mocked<ITransactionRepository>;

    accountBalanceLockPort = {
      lockAccountsForBalanceMutation: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<AccountBalanceLockPort>;

    referenceValidator = {
      validate: jest.fn().mockResolvedValue({
        account: { id: accountId },
        destinationAccount: { id: destinationAccountId },
        category: { id: technicalCategoryId },
      }),
    } as unknown as jest.Mocked<TransactionReferenceValidator>;

    fiscalNoteLifecyclePort = {
      hasActiveByTransactionId: jest.fn().mockResolvedValue(false),
      findActiveTransactionIds: jest.fn(),
      softDeleteByTransactionId: jest.fn(),
    } as unknown as jest.Mocked<FiscalNoteTransactionLifecyclePort>;

    accountVolumeLimitService = {
      assertWithinLimit: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<AccountVolumeLimitService>;

    useCase = new ConfirmTransactionUseCase(
      dataSource,
      transactionRepository,
      accountBalanceLockPort,
      referenceValidator,
      fiscalNoteLifecyclePort,
      accountVolumeLimitService,
    );
  });

  it('locks transaction and account when confirming a pending transaction', async () => {
    const tx = createMockTransaction();
    transactionRepository.findByIdAndUserIdForUpdate.mockResolvedValue(tx);

    const result = await useCase.execute({
      userId,
      transactionId,
    });

    expect(result).toBe(tx);
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(transactionRepository.findByIdAndUserIdForUpdate).toHaveBeenCalledWith(transactionId, userId, { manager });
    expect(accountBalanceLockPort.lockAccountsForBalanceMutation).toHaveBeenCalledWith(
      { userId, accountIds: [accountId, accountId] },
      { manager },
    );
    expect(referenceValidator.validate).toHaveBeenCalledWith(
      {
        userId,
        accountId,
        destinationAccountId: null,
        categoryId,
        type: TransactionType.EXPENSE,
      },
      { manager },
    );
    expect(tx.confirm).toHaveBeenCalledWith({ categoryId: technicalCategoryId });
    expect(transactionRepository.save).toHaveBeenCalledWith(tx, { manager });
    expect(fiscalNoteLifecyclePort.hasActiveByTransactionId).toHaveBeenCalledWith(transactionId, { manager });
    expect(tx.setHasFiscalNote).toHaveBeenCalledWith(false);
  });

  it('sets hasFiscalNote=true when confirming an EXPENSE with an active fiscal note', async () => {
    const tx = createMockTransaction({ type: TransactionType.EXPENSE });
    transactionRepository.findByIdAndUserIdForUpdate.mockResolvedValue(tx);
    fiscalNoteLifecyclePort.hasActiveByTransactionId.mockResolvedValue(true);

    await useCase.execute({
      userId,
      transactionId,
    });

    expect(tx.setHasFiscalNote).toHaveBeenCalledWith(true);
    expect(transactionRepository.save).toHaveBeenCalledWith(tx, { manager });
  });

  it('keeps the stored type and locks origin and destination accounts when confirming a TRANSFER with a patch', async () => {
    const tx = createMockTransaction({ type: TransactionType.TRANSFER, destinationAccountId });
    transactionRepository.findByIdAndUserIdForUpdate.mockResolvedValue(tx);

    const result = await useCase.execute({ userId, transactionId, patch: { amountCents: 500 } });

    expect(result).toBe(tx);
    expect(accountBalanceLockPort.lockAccountsForBalanceMutation).toHaveBeenCalledWith(
      { userId, accountIds: [accountId, destinationAccountId, accountId, destinationAccountId] },
      { manager },
    );
    expect(referenceValidator.validate).toHaveBeenCalledWith(
      {
        userId,
        accountId,
        destinationAccountId,
        categoryId,
        type: TransactionType.TRANSFER,
      },
      { manager },
    );
    expect(tx.confirm).toHaveBeenCalledWith({ amountCents: 500, categoryId: technicalCategoryId });
  });

  it('rejects when transaction is already effective', async () => {
    const tx = createMockTransaction({ isEffective: true });
    transactionRepository.findByIdAndUserIdForUpdate.mockResolvedValue(tx);

    await expect(useCase.execute({ userId, transactionId, patch: { amountCents: 500 } })).rejects.toThrow(
      TransactionAlreadyEffectiveError,
    );

    expect(accountBalanceLockPort.lockAccountsForBalanceMutation).not.toHaveBeenCalled();
  });

  it('rejects when transaction is not found', async () => {
    transactionRepository.findByIdAndUserIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        userId,
        transactionId,
        patch: { amountCents: 500 },
      }),
    ).rejects.toThrow(TransactionNotFoundError);
  });

  it('confirms without patch through the volume check using the unchanged persisted shape', async () => {
    const tx = createMockTransaction();
    transactionRepository.findByIdAndUserIdForUpdate.mockResolvedValue(tx);
    (tx as unknown as { amountCents: number }).amountCents = 1000;

    await useCase.execute({ userId, transactionId });

    expect(accountVolumeLimitService.assertWithinLimit).toHaveBeenCalledWith(
      {
        userId,
        next: tx,
        previous: {
          transactionId,
          type: TransactionType.EXPENSE,
          accountId,
          destinationAccountId: null,
          amountCents: 1000,
        },
      },
      { manager },
    );
  });

  it('rejects with AccountAmountLimitExceededError and does not save when the confirm patch would overflow the account volume', async () => {
    const tx = createMockTransaction();
    transactionRepository.findByIdAndUserIdForUpdate.mockResolvedValue(tx);
    accountVolumeLimitService.assertWithinLimit.mockRejectedValue(new AccountAmountLimitExceededError());

    await expect(useCase.execute({ userId, transactionId, patch: { amountCents: 100_000_000_000 } })).rejects.toThrow(
      AccountAmountLimitExceededError,
    );

    expect(transactionRepository.save).not.toHaveBeenCalled();
  });
});
