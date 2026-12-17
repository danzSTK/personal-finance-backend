import { ACCOUNT_VOLUME_CENTS_MAX } from '@/common/models/constants';
import { TransactionType } from '@/common/models/enums';
import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { AccountBalanceQueryPort } from '@/modules/accounts/application/ports/account-balance-query.port';
import { AccountAmountLimitExceededError } from '@/modules/transactions/application/errors';
import { Transaction } from '@/modules/transactions/domain/entities/transaction.entity';
import { Injectable } from '@nestjs/common';

export interface TransactionVolumeShape {
  type: TransactionType;
  accountId: string;
  destinationAccountId: string | null;
  amountCents: number;
}

export interface AssertAccountVolumeWithinLimitInput {
  userId: string;
  next: TransactionVolumeShape;
  /** Estado persistido do lançamento que está sendo alterado; ausente na criação. */
  previous?: TransactionVolumeShape & { transactionId: string };
}

/** Congela os campos que definem o volume antes de o agregado ser alterado em memória. */
export function toVolumeSnapshot(transaction: Transaction): TransactionVolumeShape & { transactionId: string } {
  return {
    transactionId: transaction.id,
    type: transaction.type,
    accountId: transaction.accountId,
    destinationAccountId: transaction.destinationAccountId,
    amountCents: transaction.amountCents,
  };
}

/**
 * Garante `saldo inicial + soma dos lançamentos <= Number.MAX_SAFE_INTEGER` por conta.
 * Deve rodar na mesma transação de banco, depois do lock das contas, e antes de persistir.
 */
@Injectable()
export class AccountVolumeLimitService {
  private static readonly MAX_VOLUME = BigInt(ACCOUNT_VOLUME_CENTS_MAX);

  constructor(private readonly accountBalanceQueryPort: AccountBalanceQueryPort) {}

  async assertWithinLimit(
    input: AssertAccountVolumeWithinLimitInput,
    options: Required<IRepositoryOptions>,
  ): Promise<void> {
    const accountIds = this.resolveIncreasedAccountIds(input);

    if (accountIds.length === 0) {
      return;
    }

    const volumes = await this.accountBalanceQueryPort.getAccountVolumes(
      {
        userId: input.userId,
        accountIds,
        excludeTransactionId: input.previous?.transactionId,
      },
      options,
    );
    const amountCents = BigInt(input.next.amountCents);

    if (volumes.some(volume => volume.volumeCents + amountCents > AccountVolumeLimitService.MAX_VOLUME)) {
      throw new AccountAmountLimitExceededError();
    }
  }

  /**
   * Contas cujo volume cresce com a mudança: participantes novas ou com valor maior que o persistido. Alterações que não
   * aumentam o volume (ex.: reduzir valor, editar descrição) seguem permitidas mesmo em contas legadas acima do teto.
   */
  private resolveIncreasedAccountIds(input: AssertAccountVolumeWithinLimitInput): string[] {
    const nextAccountIds = AccountVolumeLimitService.participatingAccountIds(input.next);
    const previous = input.previous;

    if (!previous) {
      return nextAccountIds;
    }

    const previousAccountIds = new Set(AccountVolumeLimitService.participatingAccountIds(previous));
    const amountIncreased = input.next.amountCents > previous.amountCents;

    return nextAccountIds.filter(accountId => amountIncreased || !previousAccountIds.has(accountId));
  }

  private static participatingAccountIds(shape: TransactionVolumeShape): string[] {
    return shape.type === TransactionType.TRANSFER && shape.destinationAccountId
      ? [shape.accountId, shape.destinationAccountId]
      : [shape.accountId];
  }
}
