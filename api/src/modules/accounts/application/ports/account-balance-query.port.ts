import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import {
  AccountVolume,
  GetAccountVolumesInput,
} from '@/modules/accounts/domain/repositories/account-balance.repository.interface';

export interface GetAccountCurrentBalanceInput {
  userId: string;
  accountId: string;
}

export abstract class AccountBalanceQueryPort {
  abstract getCurrentBalanceCents(
    input: GetAccountCurrentBalanceInput,
    options?: IRepositoryOptions,
  ): Promise<number | null>;

  /**
   * Volume de cada conta (`saldo inicial + soma de amount_cents` de todos os lançamentos não excluídos, de qualquer
   * status/tipo, incluindo pernas de transferência). Contas inexistentes ou de outro usuário não aparecem no resultado.
   */
  abstract getAccountVolumes(input: GetAccountVolumesInput, options?: IRepositoryOptions): Promise<AccountVolume[]>;
}
