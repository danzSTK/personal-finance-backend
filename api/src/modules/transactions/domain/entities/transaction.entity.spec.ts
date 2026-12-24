import { TRANSACTION_AMOUNT_CENTS_MAX } from '@/common/models/constants';
import { TransactionDirection, TransactionStatus, TransactionType } from '@/common/models/enums';
import { DateOnlyString, toDateOnly } from '@/common/utils/date-only';
import { Transaction } from '@/modules/transactions/domain/entities/transaction.entity';
import {
  InvalidTransactionError,
  TransactionCannotDeleteTransferError,
  TransactionInvalidStateTransitionError,
} from '@/modules/transactions/domain/errors';

describe('Transaction', () => {
  const transactionId = '2f9f2b7d-881e-41bd-9cde-27f7e10f30f0';
  const userId = '5e37b15e-4f8e-494f-a5cd-31f53e773a74';
  const accountId = 'a6e1a79f-6fbd-441d-93b7-458de6cf1f35';
  const destinationAccountId = 'dfe3f523-c1ad-426e-a822-4f708db64719';
  const categoryId = '4d8d1ac9-6ce7-4d51-8899-6e9dfd430952';

  it('creates an effective expense transaction with positive amount cents', () => {
    const transaction = createTransaction();

    expect(transaction.amountCents).toBe(1990);
    expect(transaction.date).toBe('2026-06-23');
    expect(transaction.status).toBe(TransactionStatus.EFFECTIVE);
    expect(transaction.effectiveAt).toBeInstanceOf(Date);
  });

  it('rejects invalid date-only strings', () => {
    expect(() => createTransaction({ date: '2026-02-31' as DateOnlyString })).toThrow(InvalidTransactionError);
    expect(() => createTransaction({ date: '2026-6-3' as DateOnlyString })).toThrow(InvalidTransactionError);
  });

  it('rejects zero or negative amount cents', () => {
    expect(() => createTransaction({ amountCents: 0 })).toThrow(InvalidTransactionError);
    expect(() => createTransaction({ amountCents: -1 })).toThrow(InvalidTransactionError);
  });

  it('accepts amount cents exactly at the per-transaction cap and rejects one cent above it', () => {
    expect(createTransaction({ amountCents: TRANSACTION_AMOUNT_CENTS_MAX }).amountCents).toBe(
      TRANSACTION_AMOUNT_CENTS_MAX,
    );
    expect(() => createTransaction({ amountCents: TRANSACTION_AMOUNT_CENTS_MAX + 1 })).toThrow(InvalidTransactionError);
    expect(() => createTransaction({ amountCents: Number.MAX_SAFE_INTEGER })).toThrow(InvalidTransactionError);
  });

  describe('legacy row above the amount cap', () => {
    const legacyAmountCents = TRANSACTION_AMOUNT_CENTS_MAX * 10;
    const buildLegacy = (status = TransactionStatus.PENDING): Transaction =>
      Transaction.reconstitute(
        {
          userId,
          accountId,
          destinationAccountId: null,
          categoryId,
          type: TransactionType.EXPENSE,
          status,
          amountCents: legacyAmountCents,
          date: toDateOnly('2026-06-23'),
          effectiveAt: null,
          description: 'Legado',
          direction: null,
          deletedAt: null,
          createdAt: new Date('2026-06-23T12:00:00.000Z'),
          updatedAt: new Date('2026-06-23T12:00:00.000Z'),
        },
        transactionId,
      );

    it('allows editing other fields without revalidating the unchanged amount', () => {
      const legacy = buildLegacy();

      legacy.applyPatch({ description: 'Nova descrição', amountCents: legacyAmountCents });

      expect(legacy.description).toBe('Nova descrição');
      expect(legacy.amountCents).toBe(legacyAmountCents);
    });

    it('allows confirming with a patch that does not change the amount', () => {
      const legacy = buildLegacy();

      legacy.confirm({ description: 'Confirmada' });

      expect(legacy.status).toBe(TransactionStatus.EFFECTIVE);
      expect(legacy.amountCents).toBe(legacyAmountCents);
    });

    it('rejects setting a different amount above the cap and accepts reducing it to the cap', () => {
      const legacy = buildLegacy();

      expect(() => legacy.applyPatch({ amountCents: TRANSACTION_AMOUNT_CENTS_MAX + 1 })).toThrow(
        InvalidTransactionError,
      );
      expect(legacy.amountCents).toBe(legacyAmountCents);

      legacy.applyPatch({ amountCents: TRANSACTION_AMOUNT_CENTS_MAX });
      expect(legacy.amountCents).toBe(TRANSACTION_AMOUNT_CENTS_MAX);
    });

    it('still rejects setting the amount above the cap on a regular row', () => {
      const regular = createTransaction();

      expect(() => regular.applyPatch({ amountCents: TRANSACTION_AMOUNT_CENTS_MAX + 1 })).toThrow(
        InvalidTransactionError,
      );
    });
  });

  it('requires destination account only for transfers', () => {
    expect(() =>
      createTransaction({
        type: TransactionType.TRANSFER,
        destinationAccountId: null,
      }),
    ).toThrow(InvalidTransactionError);

    expect(() =>
      createTransaction({
        type: TransactionType.EXPENSE,
        destinationAccountId,
      }),
    ).toThrow(InvalidTransactionError);
  });

  it('keeps the type and the type-specific fields on applyPatch and confirm', () => {
    const transfer = createTransaction({
      type: TransactionType.TRANSFER,
      status: TransactionStatus.PENDING,
      effectiveAt: null,
      destinationAccountId,
    });

    transfer.applyPatch({ amountCents: 700 });
    expect(transfer.type).toBe(TransactionType.TRANSFER);
    expect(transfer.destinationAccountId).toBe(destinationAccountId);

    transfer.confirm({ description: 'Mensalidade' });
    expect(transfer.type).toBe(TransactionType.TRANSFER);
    expect(transfer.destinationAccountId).toBe(destinationAccountId);
    expect(transfer.direction).toBeNull();

    const adjustment = createTransaction({
      type: TransactionType.ADJUSTMENT,
      direction: TransactionDirection.INCREASE,
      description: 'Ajuste',
    });

    adjustment.applyPatch({ direction: TransactionDirection.DECREASE });
    expect(adjustment.type).toBe(TransactionType.ADJUSTMENT);
    expect(adjustment.direction).toBe(TransactionDirection.DECREASE);
  });

  it('requires direction and description for adjustments', () => {
    expect(() =>
      createTransaction({
        type: TransactionType.ADJUSTMENT,
        direction: null,
        description: 'Correção de saldo',
      }),
    ).toThrow(InvalidTransactionError);

    expect(() =>
      createTransaction({
        type: TransactionType.ADJUSTMENT,
        direction: TransactionDirection.INCREASE,
        description: null,
      }),
    ).toThrow(InvalidTransactionError);
  });

  it('confirms a pending transaction and sets effectiveAt', () => {
    const transaction = createTransaction({
      status: TransactionStatus.PENDING,
      effectiveAt: null,
    });

    transaction.confirm({ amountCents: 2500 });

    expect(transaction.status).toBe(TransactionStatus.EFFECTIVE);
    expect(transaction.amountCents).toBe(2500);
    expect(transaction.effectiveAt).toBeInstanceOf(Date);
  });

  it('rejects confirming an already effective transaction', () => {
    const transaction = createTransaction();

    expect(() => transaction.confirm()).toThrow(TransactionInvalidStateTransitionError);
  });

  it('soft deletes non-transfer transactions and rejects transfer deletion', () => {
    const expense = createTransaction();
    expense.delete();

    expect(expense.deletedAt).toBeInstanceOf(Date);

    const transfer = createTransaction({
      type: TransactionType.TRANSFER,
      destinationAccountId,
    });

    expect(() => transfer.delete()).toThrow(TransactionCannotDeleteTransferError);
  });

  it('defaults hasFiscalNote to false in create/reconstitute and supports fiscal note only for EXPENSE', () => {
    const expense = createTransaction({ type: TransactionType.EXPENSE });
    const income = createTransaction({ type: TransactionType.INCOME });
    const transfer = createTransaction({ type: TransactionType.TRANSFER, destinationAccountId });
    const adjustment = createTransaction({
      type: TransactionType.ADJUSTMENT,
      direction: TransactionDirection.INCREASE,
      description: 'Ajuste',
    });

    expect(expense.hasFiscalNote).toBe(false);
    expense.setHasFiscalNote(true);
    expect(expense.hasFiscalNote).toBe(true);
    expense.setHasFiscalNote(false);
    expect(expense.hasFiscalNote).toBe(false);

    expect(expense.supportsFiscalNote()).toBe(true);
    expect(income.supportsFiscalNote()).toBe(false);
    expect(transfer.supportsFiscalNote()).toBe(false);
    expect(adjustment.supportsFiscalNote()).toBe(false);

    expect(expense.supportsAttachments()).toBe(true);
    expect(income.supportsAttachments()).toBe(true);
    expect(transfer.supportsAttachments()).toBe(false);
    expect(adjustment.supportsAttachments()).toBe(false);

    const now = new Date('2026-06-23T12:00:00.000Z');
    const reconstituted = Transaction.reconstitute(
      {
        userId,
        accountId,
        destinationAccountId: null,
        categoryId,
        type: TransactionType.EXPENSE,
        status: TransactionStatus.EFFECTIVE,
        amountCents: 1990,
        date: toDateOnly('2026-06-23'),
        effectiveAt: now,
        description: 'Mercado',
        direction: null,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      },
      transactionId,
    );
    expect(reconstituted.hasFiscalNote).toBe(false);
  });

  function createTransaction(overrides: Partial<Parameters<typeof Transaction.create>[0]> = {}): Transaction {
    const now = new Date('2026-06-23T12:00:00.000Z');
    const status = overrides.status ?? TransactionStatus.EFFECTIVE;

    return Transaction.create(
      {
        userId,
        accountId,
        destinationAccountId: null,
        categoryId,
        type: TransactionType.EXPENSE,
        status,
        amountCents: 1990,
        date: toDateOnly('2026-06-23'),
        effectiveAt: status === TransactionStatus.EFFECTIVE ? now : null,
        description: 'Mercado',
        direction: null,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
      },
      transactionId,
    );
  }
});
