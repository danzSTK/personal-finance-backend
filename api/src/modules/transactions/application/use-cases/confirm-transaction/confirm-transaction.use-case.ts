import { TransactionType } from '@/common/models/enums';
import { AccountBalanceLockPort } from '@/modules/accounts/application/ports/account-balance-lock.port';
import { FiscalNoteTransactionLifecyclePort } from '@/modules/fiscal-notes/application/ports';
import { TransactionAlreadyEffectiveError, TransactionNotFoundError } from '@/modules/transactions/application/errors';
import {
  AccountVolumeLimitService,
  toVolumeSnapshot,
} from '@/modules/transactions/application/services/account-volume-limit.service';
import { TransactionReferenceValidator } from '@/modules/transactions/application/services/transaction-reference-validator.service';
import {
  ConfirmTransactionUseCaseInput,
  ConfirmTransactionUseCaseOutput,
} from '@/modules/transactions/application/use-cases/confirm-transaction/confirm-transaction.dto';
import { ITransactionRepository } from '@/modules/transactions/domain/repositories/transaction.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class ConfirmTransactionUseCase {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly transactionRepository: ITransactionRepository,
    private readonly accountBalanceLockPort: AccountBalanceLockPort,
    private readonly transactionReferenceValidator: TransactionReferenceValidator,
    private readonly fiscalNoteLifecyclePort: FiscalNoteTransactionLifecyclePort,
    private readonly accountVolumeLimitService: AccountVolumeLimitService,
  ) {}

  async execute(input: ConfirmTransactionUseCaseInput): Promise<ConfirmTransactionUseCaseOutput> {
    const patch = input.patch ?? {};

    return this.dataSource.transaction(async manager => {
      const options = { manager };
      const transaction = await this.transactionRepository.findByIdAndUserIdForUpdate(
        input.transactionId,
        input.userId,
        options,
      );

      if (!transaction) {
        throw new TransactionNotFoundError();
      }

      if (transaction.isEffective) {
        throw new TransactionAlreadyEffectiveError();
      }

      const hasActiveFiscalNote = await this.fiscalNoteLifecyclePort.hasActiveByTransactionId(
        input.transactionId,
        options,
      );

      const nextAccountId = patch.accountId ?? transaction.accountId;
      const nextDestinationAccountId =
        transaction.type === TransactionType.TRANSFER
          ? (patch.destinationAccountId ?? transaction.destinationAccountId)
          : null;

      const accountIdsToLock = [
        transaction.accountId,
        transaction.destinationAccountId,
        nextAccountId,
        nextDestinationAccountId,
      ].filter((id): id is string => id !== null);

      await this.accountBalanceLockPort.lockAccountsForBalanceMutation(
        {
          userId: input.userId,
          accountIds: accountIdsToLock,
        },
        options,
      );

      const references = await this.transactionReferenceValidator.validate(
        {
          userId: input.userId,
          accountId: nextAccountId,
          destinationAccountId: nextDestinationAccountId,
          categoryId: patch.categoryId ?? transaction.categoryId,
          type: transaction.type,
        },
        options,
      );

      const previousVolume = toVolumeSnapshot(transaction);

      transaction.confirm({
        ...patch,
        categoryId: references.category.id,
      });

      // Confirmar não altera o volume; o patch opcional (valor, conta) pode alterar.
      await this.accountVolumeLimitService.assertWithinLimit(
        { userId: input.userId, next: transaction, previous: previousVolume },
        options,
      );

      const saved = await this.transactionRepository.save(transaction, options);
      saved.setHasFiscalNote(hasActiveFiscalNote);

      return saved;
    });
  }
}
