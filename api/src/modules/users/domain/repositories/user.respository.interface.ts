import { AuthProviderType } from '@/common/models/enums';
import { IRepositoryOptions } from '@/common/models/interfaces/repository-options.interface';
import { User } from '../entities/user.entity';
import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserName } from '../value-objects/user-name.value-object';

export abstract class IUserRepository {
  abstract findById(id: string, options?: IRepositoryOptions): Promise<User | null>;
  abstract findByIdForUpdate(id: string, options: Required<IRepositoryOptions>): Promise<User | null>;
  /**
   * Igual a `findByIdForUpdate`, mas carrega `password_hash` dos auth providers.
   * Somente para fluxos que precisam verificar ou trocar a senha.
   */
  abstract findByIdWithCredentialsForUpdate(id: string, options: Required<IRepositoryOptions>): Promise<User | null>;
  abstract findCredentialVersionById(id: string, options?: IRepositoryOptions): Promise<number | null>;
  abstract findByEmail(email: Email, options?: IRepositoryOptions): Promise<User | null>;
  /**
   * Caminho dedicado e sem cache que carrega `password_hash` dos auth providers.
   * Somente para validação de credenciais; leituras comuns nunca carregam o hash.
   */
  abstract findCredentialsByEmail(email: Email, options?: IRepositoryOptions): Promise<User | null>;
  abstract findByUserName(userName: UserName, options?: IRepositoryOptions): Promise<User | null>;
  abstract findByAuthProvider(
    provider: AuthProviderType,
    providerUserId: string,
    options?: IRepositoryOptions,
  ): Promise<User | null>;

  abstract usernameAlreadyExists(userName: UserName, options?: IRepositoryOptions): Promise<boolean>;
  abstract markChangelogSeen(userId: string, seenAt: Date, options?: IRepositoryOptions): Promise<Date | null>;
  abstract save(user: User, options?: IRepositoryOptions): Promise<User>;
}
