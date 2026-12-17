import { BcryptHashService } from '@/common/bcrypt-hash.service';
import { Email } from '@/common/domain/value-objects/email.value-object';
import { AuthProviderType, UserStatus } from '@/common/models/enums';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { ENTITIES } from '@/config/entities';
import { RedisService } from '@/database/redis/redis.service';
import { LinkEmailProviderUseCase } from '@/modules/auth/application/use-cases/link-email-provider/link-email-provider.use-case';
import { ValidateCredentialsUseCase } from '@/modules/auth/application/use-cases/validate-credentials/validate-credentials.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { AuthProviderFactory } from '@/modules/users/domain/factories/auth-provider.factory';
import { HashedPassword } from '@/modules/users/domain/value-objects/hashed-password.value-object';
import { RedisUserCacheInvalidator } from '@/modules/users/infrastructure/cache/redis-user-cache-invalidator';
import { CachedUserRepository } from '@/modules/users/infrastructure/persistence/cached-user.repository';
import { UserOrmEntity } from '@/modules/users/infrastructure/persistence/user-orm-entity';
import { UserRepository } from '@/modules/users/infrastructure/persistence/user.repository';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

describe('User password hash isolation (Postgres + Redis integration)', () => {
  const redisPassword = 'integration-redis-password';
  let postgres: StartedPostgreSqlContainer;
  let redisContainer: StartedRedisContainer;
  let dataSource: DataSource;
  let redisClient: Redis;
  let baseRepository: UserRepository;
  let cachedRepository: CachedUserRepository;
  let hashService: BcryptHashService;
  let validateCredentials: ValidateCredentialsUseCase;
  let linkEmailProvider: LinkEmailProviderUseCase;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine').start();
    redisContainer = await new RedisContainer('redis:7-alpine').withPassword(redisPassword).start();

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

    redisClient = new Redis({
      host: redisContainer.getHost(),
      port: redisContainer.getPort(),
      password: redisPassword,
      maxRetriesPerRequest: 1,
    });
    const redisService = new RedisService(redisClient);

    hashService = new BcryptHashService();
    baseRepository = new UserRepository(dataSource.getRepository(UserOrmEntity));
    cachedRepository = new CachedUserRepository(
      baseRepository,
      redisService,
      new RedisUserCacheInvalidator(redisService),
    );
    validateCredentials = new ValidateCredentialsUseCase(cachedRepository, hashService);
    linkEmailProvider = new LinkEmailProviderUseCase(cachedRepository, hashService, dataSource);
  });

  afterAll(async () => {
    if (redisClient) {
      redisClient.disconnect();
    }
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
    await redisContainer?.stop();
    await postgres?.stop();
  });

  it('does not load the hash on common reads and never writes it to Redis', async () => {
    const fixture = await createCredentialsUser();

    const byId = await cachedRepository.findById(fixture.userId);
    const byEmail = await cachedRepository.findByEmail(Email.reconstitute(fixture.email));
    const byProvider = await cachedRepository.findByAuthProvider(AuthProviderType.EMAIL, fixture.email);
    const baseById = await baseRepository.findById(fixture.userId);

    for (const user of [byId, byEmail, byProvider, baseById]) {
      expect(user?.getCredentialsAuthProvider()?.isPasswordHashLoaded()).toBe(false);
    }

    const cachedPayload = await redisClient.get(CacheKeys.users.byId(fixture.userId));
    expect(cachedPayload).not.toBeNull();
    expect(cachedPayload).not.toContain('passwordHash');
    expect(cachedPayload).not.toContain('$2');
    expect(await userCacheKeysContainingHash()).toEqual([]);

    const hydratedFromCache = await cachedRepository.findById(fixture.userId);
    expect(hydratedFromCache?.getCredentialsAuthProvider()?.isPasswordHashLoaded()).toBe(false);
  });

  it('ignores entries written under the legacy unversioned key', async () => {
    const fixture = await createCredentialsUser();
    const legacyPayload = {
      id: fixture.userId,
      email: 'legacy-cache@example.com',
      userName: null,
      firstName: 'Legacy',
      lastName: null,
      status: UserStatus.ACTIVE,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      authProviders: [],
    };
    await redisClient.set(`users:id:${fixture.userId}`, JSON.stringify(legacyPayload));

    const user = await cachedRepository.findById(fixture.userId);

    expect(user?.email.value).toBe(fixture.email);
    expect(user?.firstName).toBeNull();
  });

  it('signs in through the dedicated credentials path regardless of what the cache holds', async () => {
    const fixture = await createCredentialsUser();
    await cachedRepository.findById(fixture.userId);

    const authenticated = await validateCredentials.execute({ email: fixture.email, password: fixture.password });
    const wrongPassword = await validateCredentials.execute({ email: fixture.email, password: 'Wrong-password-1!' });

    expect(authenticated?.id).toBe(fixture.userId);
    expect(wrongPassword).toBeNull();
    expect(await userCacheKeysContainingHash()).toEqual([]);
  });

  it('preserves the stored hash when a user loaded without it is saved (cached and uncached paths)', async () => {
    const fixture = await createCredentialsUser();
    const originalHash = await readPasswordHash(fixture.userId, AuthProviderType.EMAIL);

    const loadedFromDb = await baseRepository.findById(fixture.userId);
    loadedFromDb!.changerFirstName('Maria');
    await baseRepository.save(loadedFromDb!);

    expect(await readPasswordHash(fixture.userId, AuthProviderType.EMAIL)).toBe(originalHash);

    const loadedFromCache = await cachedRepository.findById(fixture.userId);
    loadedFromCache!.changerLastName('Silva');
    await cachedRepository.save(loadedFromCache!);

    const loadedInsideTransaction = await dataSource.transaction(async manager => {
      const user = await cachedRepository.findById(fixture.userId, { manager });
      user!.changerFirstName('Joana');
      return cachedRepository.save(user!, { manager });
    });

    expect(loadedInsideTransaction.firstName).toBe('Joana');
    expect(await readPasswordHash(fixture.userId, AuthProviderType.EMAIL)).toBe(originalHash);
    await expect(
      validateCredentials.execute({ email: fixture.email, password: fixture.password }),
    ).resolves.toMatchObject({ id: fixture.userId, firstName: 'Joana', lastName: 'Silva' });
  });

  it('does not turn the hash of an OAuth-only provider into a value when saving a loaded user', async () => {
    const fixture = await createGoogleOnlyUser();

    const user = await cachedRepository.findById(fixture.userId);
    user!.changerFirstName('Oauth');
    await cachedRepository.save(user!);

    expect(await readPasswordHash(fixture.userId, AuthProviderType.GOOGLE)).toBeNull();
    expect(user!.getAuthProvider(AuthProviderType.GOOGLE, fixture.googleId)).not.toBeNull();
  });

  it('changes the password through the locked credentials path and keeps it hidden from reads', async () => {
    const fixture = await createCredentialsUser();
    const newPassword = `Changed-${randomUUID()}!`;

    await dataSource.transaction(async manager => {
      const user = await cachedRepository.findByIdWithCredentialsForUpdate(fixture.userId, { manager });
      const provider = user!.getCredentialsAuthProvider()!;

      expect(provider.isPasswordHashLoaded()).toBe(true);
      await expect(hashService.compare(fixture.password, provider.passwordHash.value)).resolves.toBe(true);

      provider.changePasswordHash(HashedPassword.reconstitute(await hashService.hash(newPassword)), new Date());
      user!.incrementCredentialVersion(new Date());
      await cachedRepository.save(user!, { manager });
    });

    await expect(validateCredentials.execute({ email: fixture.email, password: newPassword })).resolves.toMatchObject({
      id: fixture.userId,
    });
    await expect(validateCredentials.execute({ email: fixture.email, password: fixture.password })).resolves.toBeNull();

    const afterChange = await cachedRepository.findById(fixture.userId);
    expect(afterChange?.getCredentialsAuthProvider()?.isPasswordHashLoaded()).toBe(false);
    expect(await userCacheKeysContainingHash()).toEqual([]);
  });

  it('links an EMAIL provider to a Google-only user, enabling sign-in without caching the hash', async () => {
    const fixture = await createGoogleOnlyUser();
    const password = `Linked-${randomUUID()}!`;
    await cachedRepository.findById(fixture.userId);

    await linkEmailProvider.execute({ userId: fixture.userId, password });

    const authenticated = await validateCredentials.execute({ email: fixture.email, password });
    const persistedHash = await readPasswordHash(fixture.userId, AuthProviderType.EMAIL);

    expect(authenticated?.id).toBe(fixture.userId);
    await expect(hashService.compare(password, persistedHash ?? '')).resolves.toBe(true);
    expect(await readPasswordHash(fixture.userId, AuthProviderType.GOOGLE)).toBeNull();
    expect(await userCacheKeysContainingHash()).toEqual([]);
  });

  async function userCacheKeysContainingHash(): Promise<string[]> {
    const keys = await redisClient.keys('users:*');
    const offending: string[] = [];

    for (const key of keys) {
      const value = await redisClient.get(key);

      if (value && (value.includes('passwordHash') || value.includes('$2b$') || value.includes('$2a$'))) {
        offending.push(key);
      }
    }

    return offending;
  }

  async function readPasswordHash(userId: string, provider: AuthProviderType): Promise<string | null> {
    const rows = await dataSource.query<Array<{ password_hash: string | null }>>(
      'SELECT password_hash FROM auth_providers WHERE user_id = $1 AND provider = $2',
      [userId, provider],
    );

    return rows[0].password_hash;
  }

  async function createCredentialsUser(): Promise<{ userId: string; email: string; password: string }> {
    const userId = randomUUID();
    const email = `hash-cache-${randomUUID()}@example.com`;
    const password = `Strong-${randomUUID()}!`;
    const now = new Date();
    const provider = AuthProviderFactory.create(
      {
        provider: AuthProviderType.EMAIL,
        providerUserId: email,
        passwordHash: HashedPassword.reconstitute(await hashService.hash(password)),
        userId,
        createdAt: now,
        updatedAt: now,
      },
      randomUUID(),
    );

    await baseRepository.save(buildUser(userId, email, [provider], now));

    return { userId, email, password };
  }

  async function createGoogleOnlyUser(): Promise<{ userId: string; email: string; googleId: string }> {
    const userId = randomUUID();
    const email = `hash-cache-google-${randomUUID()}@example.com`;
    const googleId = randomUUID();
    const now = new Date();
    const provider = AuthProviderFactory.create(
      {
        provider: AuthProviderType.GOOGLE,
        providerUserId: googleId,
        passwordHash: null,
        userId,
        createdAt: now,
        updatedAt: now,
      },
      randomUUID(),
    );

    await baseRepository.save(buildUser(userId, email, [provider], now));

    return { userId, email, googleId };
  }

  function buildUser(
    userId: string,
    email: string,
    authProviders: ReturnType<typeof AuthProviderFactory.create>[],
    now: Date,
  ) {
    return User.reconstitute(
      {
        userName: null,
        firstName: null,
        lastName: null,
        email: Email.reconstitute(email),
        status: UserStatus.ACTIVE,
        avatarAssetId: null,
        authProviders,
        credentialVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      userId,
    );
  }
});
