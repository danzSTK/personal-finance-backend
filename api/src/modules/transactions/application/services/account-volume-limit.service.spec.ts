/* eslint-disable @typescript-eslint/unbound-method */
import { TransactionType } from '@/common/models/enums';
import { AccountBalanceQueryPort } from '@/modules/accounts/application/ports/account-balance-query.port';
import { AccountAmountLimitExceededError } from '@/modules/transactions/application/errors';
import {
  AccountVolumeLimitService,
  TransactionVolumeShape,
  toVolumeSnapshot,
} from '@/modules/transactions/application/services/account-volume-limit.service';
import { Transaction } from '@/modules/transactions/domain/entities/transaction.entity';
import { EntityManager } from 'typeorm';

describe('AccountVolumeLimitService', () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const accountId = '22222222-2222-4222-a222-222222222222';
  const destinationAccountId = '33333333-3333-4333-a333-333333333333';
  const transactionId = '44444444-4444-4444-a444-444444444444';
  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);

  let service: AccountVolumeLimitService;
  let accountBalanceQueryPort: jest.Mocked<AccountBalanceQueryPort>;
  const options = { manager: {} as EntityManager };

  const expense = (overrides: Partial<TransactionVolumeShape> = {}): TransactionVolumeShape => ({
    type: TransactionType.EXPENSE,
    accountId,
    destinationAccountId: null,
    amountCents: 1000,
    ...overrides,
  });

  beforeEach(() => {
    accountBalanceQueryPort = {
      getCurrentBalanceCents: jest.fn(),
      getAccountVolumes: jest.fn(),
    } as unknown as jest.Mocked<AccountBalanceQueryPort>;
    service = new AccountVolumeLimitService(accountBalanceQueryPort);
  });

  it('accepts a creation that lands exactly on Number.MAX_SAFE_INTEGER', async () => {
    accountBalanceQueryPort.getAccountVolumes.mockResolvedValue([{ accountId, volumeCents: maxSafe - 1000n }]);

    await expect(service.assertWithinLimit({ userId, next: expense() }, options)).resolves.toBeUndefined();

    expect(accountBalanceQueryPort.getAccountVolumes).toHaveBeenCalledWith(
      { userId, accountIds: [accountId], excludeTransactionId: undefined },
      options,
    );
  });

  it('rejects a creation that exceeds Number.MAX_SAFE_INTEGER by one cent without float precision loss', async () => {
    accountBalanceQueryPort.getAccountVolumes.mockResolvedValue([{ accountId, volumeCents: maxSafe - 999n }]);

    await expect(service.assertWithinLimit({ userId, next: expense() }, options)).rejects.toThrow(
      AccountAmountLimitExceededError,
    );
  });

  it('checks both legs of a transfer and rejects when only the destination overflows', async () => {
    accountBalanceQueryPort.getAccountVolumes.mockResolvedValue([
      { accountId, volumeCents: 0n },
      { accountId: destinationAccountId, volumeCents: maxSafe },
    ]);

    await expect(
      service.assertWithinLimit(
        { userId, next: expense({ type: TransactionType.TRANSFER, destinationAccountId }) },
        options,
      ),
    ).rejects.toThrow(AccountAmountLimitExceededError);

    expect(accountBalanceQueryPort.getAccountVolumes).toHaveBeenCalledWith(
      expect.objectContaining({ accountIds: [accountId, destinationAccountId] }),
      options,
    );
  });

  it('on update excludes the transaction itself and only checks the new account when the amount is unchanged', async () => {
    accountBalanceQueryPort.getAccountVolumes.mockResolvedValue([
      { accountId: destinationAccountId, volumeCents: maxSafe - 1000n },
    ]);

    await expect(
      service.assertWithinLimit(
        {
          userId,
          next: expense({ accountId: destinationAccountId }),
          previous: { ...expense(), transactionId },
        },
        options,
      ),
    ).resolves.toBeUndefined();

    expect(accountBalanceQueryPort.getAccountVolumes).toHaveBeenCalledWith(
      { userId, accountIds: [destinationAccountId], excludeTransactionId: transactionId },
      options,
    );
  });

  it('on update rejects an amount increase that overflows the same account', async () => {
    accountBalanceQueryPort.getAccountVolumes.mockResolvedValue([{ accountId, volumeCents: maxSafe - 1500n }]);

    await expect(
      service.assertWithinLimit(
        { userId, next: expense({ amountCents: 2000 }), previous: { ...expense(), transactionId } },
        options,
      ),
    ).rejects.toThrow(AccountAmountLimitExceededError);
  });

  it.each([
    ['unchanged shape (e.g. confirm without patch or description edit)', {}],
    ['reduced amount', { amountCents: 10 }],
  ])('does not query nor block volume-neutral updates of legacy over-limit accounts: %s', async (_label, patch) => {
    await expect(
      service.assertWithinLimit({ userId, next: expense(patch), previous: { ...expense(), transactionId } }, options),
    ).resolves.toBeUndefined();

    expect(accountBalanceQueryPort.getAccountVolumes).not.toHaveBeenCalled();
  });

  it('checks the added destination account when an existing transaction becomes a transfer', async () => {
    accountBalanceQueryPort.getAccountVolumes.mockResolvedValue([
      { accountId: destinationAccountId, volumeCents: maxSafe },
    ]);

    await expect(
      service.assertWithinLimit(
        {
          userId,
          next: expense({ type: TransactionType.TRANSFER, destinationAccountId }),
          previous: { ...expense(), transactionId },
        },
        options,
      ),
    ).rejects.toThrow(AccountAmountLimitExceededError);

    expect(accountBalanceQueryPort.getAccountVolumes).toHaveBeenCalledWith(
      expect.objectContaining({ accountIds: [destinationAccountId] }),
      options,
    );
  });

  it('toVolumeSnapshot freezes the volume-defining fields of a transaction', () => {
    const snapshot = toVolumeSnapshot({
      id: transactionId,
      type: TransactionType.TRANSFER,
      accountId,
      destinationAccountId,
      amountCents: 123,
    } as unknown as Transaction);

    expect(snapshot).toEqual({
      transactionId,
      type: TransactionType.TRANSFER,
      accountId,
      destinationAccountId,
      amountCents: 123,
    });
  });
});
