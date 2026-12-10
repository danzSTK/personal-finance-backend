import { AuthProvider } from '@/modules/users/domain/entities/auth-provider.entity';
import { AuthProviderFactory } from '@/modules/users/domain/factories/auth-provider.factory';
import { HashedPassword } from '@/modules/users/domain/value-objects/hashed-password.value-object';
import { AuthProviderOrmEntity } from '../persistence/auth-provider-orm.entity';

export class AuthProviderMapper {
  static toDomain(entity: AuthProviderOrmEntity): AuthProvider {
    return AuthProviderFactory.create(
      {
        provider: entity.provider,
        providerUserId: entity.providerUserId,
        passwordHash: AuthProviderMapper.toDomainPasswordHash(entity.passwordHash),
        userId: entity.user_id,
        createdAt: entity.created_at,
        updatedAt: entity.updated_at,
      },
      entity.id,
    );
  }

  static toOrm(authProvider: AuthProvider, userId: string): Partial<AuthProviderOrmEntity> {
    const orm: Partial<AuthProviderOrmEntity> = {
      id: authProvider.id,
      user_id: userId,
      provider: authProvider.provider,
      providerUserId: authProvider.providerUserId,
      created_at: authProvider.createdAt,
      updated_at: authProvider.updatedAt,
    };

    // Hash não carregado => chave omitida: o TypeORM não inclui a coluna no UPDATE e preserva o valor persistido.
    if (authProvider.isPasswordHashLoaded()) {
      orm.passwordHash = authProvider.passwordHash?.value ?? null;
    }

    return orm;
  }

  // `undefined` (coluna `select: false` não carregada) deve permanecer `undefined` ("não carregado").
  private static toDomainPasswordHash(value: string | null | undefined): HashedPassword | null | undefined {
    if (value === undefined) {
      return undefined;
    }

    return value ? HashedPassword.reconstitute(value) : null;
  }
}
