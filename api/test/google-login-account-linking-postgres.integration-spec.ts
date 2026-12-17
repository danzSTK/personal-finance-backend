import { BcryptHashService } from '@/common/bcrypt-hash.service';
import { AuthProviderType, UserStatus } from '@/common/models/enums';
import { SessionMetadata } from '@/common/models/interfaces';
import { ENTITIES } from '@/config/entities';
import { AccountLinkRequiredError, GoogleEmailNotVerifiedError } from '@/modules/auth/application/errors';
import { GenerateTokenUseCase } from '@/modules/auth/application/use-cases/generate-token/generate-token.use-case';
import { OAuthCallbackUseCase } from '@/modules/auth/application/use-cases/oauth-callback/oauth-callback.use-case';
import { SignUpUseCase } from '@/modules/auth/application/use-cases/sign-up/sign-up.use-case';
import { CreateUserUseCase } from '@/modules/users/application/use-cases/create-user/create-user.use-case';
import { FindUserByEmailUseCase } from '@/modules/users/application/use-cases/find-by-user-email/find-user-by-email.use-case';
import { FindUserByUserNameUseCase } from '@/modules/users/application/use-cases/find-by-user-name/find-by-user-name.use-case';
import { UserOrmEntity } from '@/modules/users/infrastructure/persistence/user-orm-entity';
import { UserRepository } from '@/modules/users/infrastructure/persistence/user.repository';
import { OutboxMessageOrmEntity } from '@/shared/outbox/persistence/outbox-message-orm.entity';
import { OutboxMessageRepository } from '@/shared/outbox/persistence/outbox-message.repository';
import { OutboxWriteService } from '@/shared/outbox/services/outbox-write.service';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

describe('Google login without automatic account linking (PostgreSQL integration)', () => {
  let postgres: StartedPostgreSqlContainer;
  let dataSource: DataSource;
  let signUp: SignUpUseCase;
  let oauthCallback: OAuthCallbackUseCase;

  const sessionMetadata: SessionMetadata = {
    browser: 'Test',
    os: 'Test',
    device: 'Test',
    ip: '127.0.0.1',
    location: 'Unknown',
    loginAt: new Date().toISOString(),
  };

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine').start();
    dataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      entities: ENTITIES,
      migrations: [join(process.cwd(), 'src/database/migrations/*{.ts,.js}')],
      synchronize: false,
      logging: false,
    });
    await dataSource.initialize();
    await dataSource.runMigrations();

    const userRepository = new UserRepository(dataSource.getRepository(UserOrmEntity));
    const outboxWriteService = new OutboxWriteService(
      new OutboxMessageRepository(dataSource.getRepository(OutboxMessageOrmEntity)),
    );
    const createUser = new CreateUserUseCase(userRepository, outboxWriteService, dataSource);
    const findUserByEmail = new FindUserByEmailUseCase(userRepository);
    const generateToken = {
      execute: jest.fn().mockResolvedValue({ accessToken: 'access-token', refreshToken: 'refresh-token' }),
    } as unknown as GenerateTokenUseCase;

    signUp = new SignUpUseCase(
      findUserByEmail,
      new FindUserByUserNameUseCase(userRepository),
      createUser,
      userRepository,
      new BcryptHashService(),
      generateToken,
      dataSource,
    );
    oauthCallback = new OAuthCallbackUseCase(findUserByEmail, createUser, userRepository, dataSource);
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
    await postgres?.stop();
  });

  const countUsers = async (): Promise<number> => {
    const [{ count }] = await dataSource.query<{ count: string }[]>('SELECT COUNT(*)::text AS count FROM users');

    return Number(count);
  };

  const providersOf = async (userId: string): Promise<{ provider: string; provider_user_id: string }[]> =>
    dataSource.query<{ provider: string; provider_user_id: string }[]>(
      'SELECT provider, provider_user_id FROM auth_providers WHERE user_id = $1 ORDER BY provider',
      [userId],
    );

  it('refuses a verified Google email that belongs to a password account and leaves it untouched', async () => {
    const email = `password-owner-${randomUUID()}@example.com`;
    const { user } = await signUp.execute({
      email,
      password: `Strong-${randomUUID()}!`,
      firstName: 'Owner',
      lastName: 'Account',
      userName: `owner_${randomUUID().slice(0, 8)}`,
      sessionMetadata,
    });
    const usersBefore = await countUsers();
    const googleId = `google-${randomUUID()}`;

    await expect(
      oauthCallback.execute({ googleId, name: 'Attacker Name', emails: [{ value: email, verified: true }] }),
    ).rejects.toBeInstanceOf(AccountLinkRequiredError);

    expect(await providersOf(user.id)).toEqual([{ provider: AuthProviderType.EMAIL, provider_user_id: email }]);
    expect(await countUsers()).toBe(usersBefore);
    expect(
      await dataSource.query<unknown[]>('SELECT 1 FROM auth_providers WHERE provider = $1 AND provider_user_id = $2', [
        AuthProviderType.GOOGLE,
        googleId,
      ]),
    ).toHaveLength(0);
  });

  it('refuses a Google profile without a verified email even when the email matches an existing account', async () => {
    const email = `unverified-${randomUUID()}@example.com`;
    const { user } = await signUp.execute({
      email,
      password: `Strong-${randomUUID()}!`,
      firstName: 'Owner',
      lastName: 'Account',
      userName: `owner_${randomUUID().slice(0, 8)}`,
      sessionMetadata,
    });
    const usersBefore = await countUsers();

    await expect(
      oauthCallback.execute({
        googleId: `google-${randomUUID()}`,
        name: 'Someone',
        emails: [{ value: email, verified: false }],
      }),
    ).rejects.toBeInstanceOf(GoogleEmailNotVerifiedError);

    expect(await providersOf(user.id)).toHaveLength(1);
    expect(await countUsers()).toBe(usersBefore);
  });

  it('creates a PENDING_PROFILE user for a verified email without an account and signs in again by googleId alone', async () => {
    const email = `new-google-${randomUUID()}@example.com`;
    const googleId = `google-${randomUUID()}`;

    const created = await oauthCallback.execute({
      googleId,
      name: 'Maria da Silva',
      emails: [{ value: email, verified: true }],
    });

    expect(created.status).toBe(UserStatus.PENDING_PROFILE);
    expect(created.email.value).toBe(email);
    expect(await providersOf(created.id)).toEqual([{ provider: AuthProviderType.GOOGLE, provider_user_id: googleId }]);

    const usersBefore = await countUsers();
    const again = await oauthCallback.execute({
      googleId,
      name: 'Maria da Silva',
      emails: [{ value: email, verified: false }],
    });
    const withoutEmail = await oauthCallback.execute({ googleId, name: 'Maria da Silva', emails: [] });

    expect(again.id).toBe(created.id);
    expect(withoutEmail.id).toBe(created.id);
    expect(await countUsers()).toBe(usersBefore);
    expect(await providersOf(created.id)).toHaveLength(1);
  });
});
