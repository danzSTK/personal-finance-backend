import { Email } from '@/common/domain/value-objects/email.value-object';
import { AuthProviderType, UserStatus } from '@/common/models/enums';
import { IHashService } from '@/common/models/interfaces';
import { User } from '@/modules/users/domain/entities/user.entity';
import { AuthProviderFactory } from '@/modules/users/domain/factories/auth-provider.factory';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { HashedPassword } from '@/modules/users/domain/value-objects/hashed-password.value-object';
import { ValidateCredentialsUseCase } from './validate-credentials.use-case';

describe('ValidateCredentialsUseCase', () => {
  const now = new Date('2026-08-01T10:00:00.000Z');
  let findCredentialsByEmail: jest.Mock;
  let findByEmail: jest.Mock;
  let compare: jest.Mock;
  let hashService: IHashService;
  let useCase: ValidateCredentialsUseCase;

  const buildUser = (status: UserStatus, withEmailProvider = true) =>
    User.reconstitute(
      {
        email: Email.reconstitute('user@example.com'),
        userName: null,
        firstName: null,
        lastName: null,
        status,
        avatarAssetId: null,
        credentialVersion: 1,
        createdAt: now,
        updatedAt: now,
        authProviders: withEmailProvider
          ? [
              AuthProviderFactory.create(
                {
                  provider: AuthProviderType.EMAIL,
                  providerUserId: 'user@example.com',
                  passwordHash: HashedPassword.reconstitute('stored-hash'),
                  userId: 'user-1',
                  createdAt: now,
                  updatedAt: now,
                },
                'provider-1',
              ),
            ]
          : [],
      },
      'user-1',
    );

  beforeEach(() => {
    jest.clearAllMocks();
    findCredentialsByEmail = jest.fn();
    findByEmail = jest.fn();
    compare = jest.fn();
    hashService = { hash: jest.fn(), compare } as unknown as IHashService;
    useCase = new ValidateCredentialsUseCase(
      { findCredentialsByEmail, findByEmail } as unknown as IUserRepository,
      hashService,
    );
  });

  it('compares the password against the hash loaded through the dedicated credentials path', async () => {
    const user = buildUser(UserStatus.ACTIVE);
    findCredentialsByEmail.mockResolvedValue(user);
    compare.mockResolvedValue(true);

    const result = await useCase.execute({ email: 'user@example.com', password: 'Secret123' });

    expect(result).toBe(user);
    expect(findCredentialsByEmail).toHaveBeenCalledWith(expect.any(Email));
    expect(findByEmail).not.toHaveBeenCalled();
    expect(compare).toHaveBeenCalledWith('Secret123', 'stored-hash');
  });

  it('returns null for an unknown email, wrong password, blocked user or user without credentials', async () => {
    findCredentialsByEmail.mockResolvedValueOnce(null);
    await expect(useCase.execute({ email: 'user@example.com', password: 'x' })).resolves.toBeNull();

    findCredentialsByEmail.mockResolvedValueOnce(buildUser(UserStatus.ACTIVE));
    compare.mockResolvedValueOnce(false);
    await expect(useCase.execute({ email: 'user@example.com', password: 'x' })).resolves.toBeNull();

    findCredentialsByEmail.mockResolvedValueOnce(buildUser(UserStatus.BLOCKED));
    compare.mockResolvedValueOnce(true);
    await expect(useCase.execute({ email: 'user@example.com', password: 'x' })).resolves.toBeNull();

    findCredentialsByEmail.mockResolvedValueOnce(buildUser(UserStatus.ACTIVE, false));
    compare.mockClear();
    await expect(useCase.execute({ email: 'user@example.com', password: 'x' })).resolves.toBeNull();
    expect(compare).not.toHaveBeenCalled();
  });
});
