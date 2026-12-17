import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { DateOnlyString } from '@/common/utils/date-only';

export interface AccountBalanceSummary {
  accountId: string;
  currentCents: number;
  projectedCents?: number;
  projectedUntil?: DateOnlyString;
}

export interface AccountSummary {
  currentCents: number;
  projectedCents?: number;
  projectedUntil?: DateOnlyString;
}

export interface GetAccountBalanceSummariesInput {
  userId: string;
  accountIds: string[];
  projectedUntil?: DateOnlyString;
}

export interface GetAccountSummaryInput {
  userId: string;
  includeArchived?: boolean;
  includeExcludedFromTotal?: boolean;
  projectedUntil?: DateOnlyString;
}

export interface GetAccountVolumesInput {
  userId: string;
  accountIds: readonly string[];
  /** Lançamento ignorado na soma (usado ao reavaliar um lançamento existente). */
  excludeTransactionId?: string;
}

/** Volume da conta: `saldo inicial + soma de amount_cents` dos lançamentos não excluídos em que ela participa. */
export interface AccountVolume {
  accountId: string;
  volumeCents: bigint;
}

export abstract class IAccountBalanceRepository {
  abstract getSummaries(
    input: GetAccountBalanceSummariesInput,
    options?: IRepositoryOptions,
  ): Promise<AccountBalanceSummary[]>;
  abstract getUserSummary(input: GetAccountSummaryInput): Promise<AccountSummary>;
  abstract getVolumes(input: GetAccountVolumesInput, options?: IRepositoryOptions): Promise<AccountVolume[]>;
}
