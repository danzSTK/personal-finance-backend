import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { AuthRequest } from '@/common/models/interfaces/auth-request.interface';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { ENTITIES } from '@/config/entities';
import { RedisService } from '@/database/redis/redis.service';
import { InvalidRefreshTokenError, PotentialSessionHijackingError } from '@/modules/auth/application/errors';
import { GenerateTokenUseCase } from '@/modules/auth/application/use-cases/generate-token/generate-token.use-case';
import { LogoutUseCase } from '@/modules/auth/application/use-cases/logout/logout.use-case';
import { RefreshTokensUseCase } from '@/modules/auth/application/use-cases/refresh-tokens/refresh-tokens.use-case';
import { RedisSessionRepository } from '@/modules/auth/infrastructure/persistence/redis-session.repository';
import { JwtRefreshStrategy } from '@/modules/auth/infrastructure/strategies/jwt-refresh.strategy';
import { JwtStrategy } from '@/modules/auth/infrastructure/strategies/jwt.strategy';
import { JwtPayloadDto } from '@/modules/auth/presentation/dto/jwt-payload.dto';
import { FindUserByIdUseCase } from '@/modules/users/application/use-cases/find-user-by-id/find-user-by-id.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { RedisUserCacheInvalidator } from '@/modules/users/infrastructure/cache/redis-user-cache-invalidator';
import { CachedUserRepository } from '@/modules/users/infrastructure/persistence/cached-user.repository';
import { UserOrmEntity } from '@/modules/users/infrastructure/persistence/user-orm-entity';
import { UserRepository } from '@/modules/users/infrastructure/persistence/user.repository';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

describe('Refresh token rotation real flow integration', () => {
  const redisPassword = 'refresh-token-rotation-integration';
  const refreshTtlSeconds = 7 * 24 * 60 * 60;
  const jwtConfiguration = {
    accessSecret: 'integration-access-secret-at-least-32-characters',
    refreshSecret: 'integration-refresh-secret-at-least-32-characters',
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
    issuer: 'https://integration.example.com',
  };
  const sessionMetadata = {
    browser: 'Jest',
    os: 'Linux',
    device: 'Integration runner',
    ip: '127.0.0.1',
    location: 'Integration',
    loginAt: new Date().toISOString(),
  };

  let postgres: StartedPostgreSqlContainer;
  let redisContainer: StartedRedisContainer;
  let dataSource: DataSource;
  let redisClient: Redis;
  let redisService: RedisService;
  let jwtService: JwtService;
  let userRepository: CachedUserRepository;
  let sessionRepository: RedisSessionRepository;
  let generateToken: GenerateTokenUseCase;
  let refreshTokens: RefreshTokensUseCase;
  let logout: LogoutUseCase;
  let jwtStrategy: JwtStrategy;
  let jwtRefreshStrategy: JwtRefreshStrategy;

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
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
    redisService = new RedisService(redisClient);

    const baseUserRepository = new UserRepository(dataSource.getRepository(UserOrmEntity));
    userRepository = new CachedUserRepository(
      baseUserRepository,
      redisService,
      new RedisUserCacheInvalidator(redisService),
    );
    sessionRepository = new RedisSessionRepository(redisService);
    jwtService = new JwtService({
      secret: jwtConfiguration.accessSecret,
      signOptions: { issuer: jwtConfiguration.issuer },
    });

    const findUserById = new FindUserByIdUseCase(userRepository);
    generateToken = new GenerateTokenUseCase(sessionRepository, jwtService, jwtConfiguration);
    refreshTokens = new RefreshTokensUseCase(
      dataSource,
      findUserById,
      userRepository,
      sessionRepository,
      generateToken,
    );
    logout = new LogoutUseCase(sessionRepository, jwtService, jwtConfiguration);
    jwtStrategy = new JwtStrategy(findUserById, userRepository, sessionRepository, jwtConfiguration);
    jwtRefreshStrategy = new JwtRefreshStrategy(jwtConfiguration, userRepository);
  });

  afterAll(async () => {
    jest.restoreAllMocks();

    if (redisService) {
      await redisService.onApplicationShutdown();
    }

    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }

    await Promise.all([postgres?.stop(), redisContainer?.stop()]);
  });

  beforeEach(async () => {
    await redisClient.flushdb();
  });

  it('rotates a legitimate refresh token once, keeping only the new session in the same family', async () => {
    const userId = await createUser();
    const first = await signIn(userId);
    const firstJti = refreshJti(first);

    const second = await refresh(first.refreshToken);
    const secondJti = refreshJti(second);

    expect(secondJti).not.toBe(firstJti);
    await expect(sessionRepository.sessionExists(userId, firstJti)).resolves.toBe(false);
    await expect(sessionRepository.sessionExists(userId, secondJti)).resolves.toBe(true);
    await expect(redisClient.zrange(CacheKeys.auth.userSessionsV2(userId), 0, -1)).resolves.toEqual([secondJti]);
    await expect(credentialVersionOf(userId)).resolves.toBe(1);
    await expect(authenticateAccess(second.accessToken)).resolves.toMatchObject({ id: userId });

    await expect(redisClient.get(CacheKeys.auth.refreshTokenFamily(userId, familyId(first)))).resolves.toBe(secondJti);
    const familyTtl = await redisClient.ttl(CacheKeys.auth.refreshTokenFamily(userId, familyId(first)));
    expect(familyTtl).toBeGreaterThan(refreshTtlSeconds - 60);
    expect(familyTtl).toBeLessThanOrEqual(refreshTtlSeconds);
    expect(familyId(second)).toBe(familyId(first));

    await expect(refresh(second.refreshToken)).resolves.toBeDefined();
  });

  it('answers a replayed token with 401, revokes every session and kills live access tokens', async () => {
    const userId = await createUser();
    const first = await signIn(userId);
    const otherDevice = await signIn(userId);
    const second = await refresh(first.refreshToken);

    await expect(authenticateAccess(second.accessToken)).resolves.toMatchObject({ id: userId });

    await expect(refresh(first.refreshToken)).rejects.toBeInstanceOf(PotentialSessionHijackingError);

    await expect(redisClient.zrange(CacheKeys.auth.userSessionsV2(userId), 0, -1)).resolves.toEqual([]);
    await expect(redisClient.smembers(CacheKeys.auth.userSessions(userId))).resolves.toEqual([]);
    await expect(credentialVersionOf(userId)).resolves.toBe(2);
    await expect(authenticateAccess(first.accessToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(authenticateAccess(second.accessToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(authenticateAccess(otherDevice.accessToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(refresh(second.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(refresh(otherDevice.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('lets exactly one of two concurrent refreshes with the same token succeed and treats the other as replay', async () => {
    const userId = await createUser();
    const first = await signIn(userId);

    const results = await Promise.allSettled([refresh(first.refreshToken), refresh(first.refreshToken)]);

    const fulfilled = results.filter((result): result is PromiseFulfilledResult<TokenPair> => {
      return result.status === 'fulfilled';
    });
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(PotentialSessionHijackingError);

    const winner = fulfilled[0].value;

    await expect(credentialVersionOf(userId)).resolves.toBe(2);
    await expect(authenticateAccess(winner.accessToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(refresh(winner.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('detects the replay of the first token even after several rotations of the chain', async () => {
    const userId = await createUser();
    const first = await signIn(userId);
    const second = await refresh(first.refreshToken);
    const third = await refresh(second.refreshToken);

    await expect(authenticateAccess(third.accessToken)).resolves.toMatchObject({ id: userId });

    await expect(refresh(first.refreshToken)).rejects.toBeInstanceOf(PotentialSessionHijackingError);

    await expect(redisClient.zrange(CacheKeys.auth.userSessionsV2(userId), 0, -1)).resolves.toEqual([]);
    await expect(familyKeys(userId)).resolves.toEqual([]);
    await expect(credentialVersionOf(userId)).resolves.toBe(2);
    await expect(authenticateAccess(third.accessToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(refresh(third.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('keeps exactly one family key per session no matter how many rotations happened', async () => {
    const userId = await createUser();
    let desktop = await signIn(userId);
    let phone = await signIn(userId);

    for (let rotation = 0; rotation < 5; rotation += 1) {
      desktop = await refresh(desktop.refreshToken);
      phone = await refresh(phone.refreshToken);
    }

    const families = await familyKeys(userId);

    expect(families.sort()).toEqual(
      [
        CacheKeys.auth.refreshTokenFamily(userId, familyId(desktop)),
        CacheKeys.auth.refreshTokenFamily(userId, familyId(phone)),
      ].sort(),
    );
    await expect(redisClient.keys(CacheKeys.auth.refreshToken(userId, '*'))).resolves.toHaveLength(2);
    await expect(redisClient.keys('auth:rt-rotated:*')).resolves.toEqual([]);
    await expect(redisClient.zrange(CacheKeys.auth.userSessionsV2(userId), 0, -1)).resolves.toHaveLength(2);
    await expect(redisClient.get(CacheKeys.auth.refreshTokenFamily(userId, familyId(desktop)))).resolves.toBe(
      refreshJti(desktop),
    );
  });

  it('rotates a legacy token issued before families into a new family without replay detection', async () => {
    const userId = await createUser();
    const legacy = await signLegacySession(userId);
    const legacyJti = refreshJti(legacy);

    expect(jwtService.decode<JwtPayloadDto>(legacy.refreshToken).fid).toBeUndefined();

    const rotated = await refresh(legacy.refreshToken);

    expect(familyId(rotated)).toEqual(expect.any(String));
    await expect(sessionRepository.sessionExists(userId, legacyJti)).resolves.toBe(false);
    await expect(redisClient.zrange(CacheKeys.auth.userSessionsV2(userId), 0, -1)).resolves.toEqual([
      refreshJti(rotated),
    ]);
    await expect(redisClient.smembers(CacheKeys.auth.userSessions(userId))).resolves.toEqual([]);
    await expect(redisClient.get(CacheKeys.auth.refreshTokenFamily(userId, familyId(rotated)))).resolves.toBe(
      refreshJti(rotated),
    );

    await expect(refresh(legacy.refreshToken)).rejects.toBeInstanceOf(InvalidRefreshTokenError);
    await expect(credentialVersionOf(userId)).resolves.toBe(1);
    await expect(refresh(rotated.refreshToken)).resolves.toBeDefined();
  });

  it('does not expose the family in the active session listing', async () => {
    const userId = await createUser();
    const first = await signIn(userId);

    const sessions = await sessionRepository.getActiveSessions(userId, refreshJti(first));

    expect(sessions).toEqual([{ jti: refreshJti(first), isCurrent: true, ...sessionMetadata }]);
  });

  it('removes the family when the session is revoked by jti and then answers a plain 401', async () => {
    const userId = await createUser();
    const revoked = await signIn(userId);
    const remaining = await signIn(userId);

    await sessionRepository.revokeSession(userId, refreshJti(revoked));

    await expect(redisClient.exists(CacheKeys.auth.refreshTokenFamily(userId, familyId(revoked)))).resolves.toBe(0);
    await expect(refresh(revoked.refreshToken)).rejects.toBeInstanceOf(InvalidRefreshTokenError);
    await expect(credentialVersionOf(userId)).resolves.toBe(1);
    await expect(refresh(remaining.refreshToken)).resolves.toBeDefined();
  });

  it('keeps the live chain when a stale, already-rotated jti is revoked', async () => {
    const userId = await createUser();
    const first = await signIn(userId);
    const second = await refresh(first.refreshToken);

    await sessionRepository.revokeSession(userId, refreshJti(first));

    await expect(refresh(second.refreshToken)).resolves.toBeDefined();
  });

  it('removes every family when all sessions are revoked', async () => {
    const userId = await createUser();
    const first = await signIn(userId);
    const second = await refresh((await signIn(userId)).refreshToken);

    await sessionRepository.revokeAllSessions(userId);

    await expect(familyKeys(userId)).resolves.toEqual([]);
    await expect(redisClient.keys(CacheKeys.auth.refreshToken(userId, '*'))).resolves.toEqual([]);
    await expect(refresh(first.refreshToken)).rejects.toBeInstanceOf(InvalidRefreshTokenError);
    await expect(refresh(second.refreshToken)).rejects.toBeInstanceOf(InvalidRefreshTokenError);
  });

  it('does not revoke other sessions when a logged-out refresh token is presented', async () => {
    const userId = await createUser();
    const loggedOut = await signIn(userId);
    const remaining = await signIn(userId);

    await logout.execute({ userId, accessToken: loggedOut.accessToken, refreshToken: loggedOut.refreshToken });

    await expect(redisClient.exists(CacheKeys.auth.refreshTokenFamily(userId, familyId(loggedOut)))).resolves.toBe(0);
    await expect(refresh(loggedOut.refreshToken)).rejects.toBeInstanceOf(InvalidRefreshTokenError);

    await expect(redisClient.zrange(CacheKeys.auth.userSessionsV2(userId), 0, -1)).resolves.toEqual([
      refreshJti(remaining),
    ]);
    await expect(credentialVersionOf(userId)).resolves.toBe(1);
    await expect(authenticateAccess(remaining.accessToken)).resolves.toMatchObject({ id: userId });
    await expect(refresh(remaining.refreshToken)).resolves.toBeDefined();
  });

  it('treats a refresh token whose session expired as a plain 401', async () => {
    const userId = await createUser();
    const first = await signIn(userId);
    const other = await signIn(userId);

    await redisClient.del(
      CacheKeys.auth.refreshToken(userId, refreshJti(first)),
      CacheKeys.auth.refreshTokenFamily(userId, familyId(first)),
    );

    await expect(refresh(first.refreshToken)).rejects.toBeInstanceOf(InvalidRefreshTokenError);

    await expect(credentialVersionOf(userId)).resolves.toBe(1);
    await expect(sessionRepository.sessionExists(userId, refreshJti(other))).resolves.toBe(true);
  });

  /** Mirrors the `POST /auth/refresh` pipeline: JwtRefreshGuard/strategy, then the use case. */
  async function refresh(refreshToken: string): Promise<TokenPair> {
    const payload = jwtService.verify<JwtPayloadDto>(refreshToken, {
      secret: jwtConfiguration.refreshSecret,
      issuer: jwtConfiguration.issuer,
    });
    const { id, oldRefreshTokenJti, familyId: oldFamilyId } = await jwtRefreshStrategy.validate(payload);

    return refreshTokens.execute({ userId: id, oldJti: oldRefreshTokenJti, oldFamilyId, sessionMetadata });
  }

  /** Mirrors the global `JwtAuthGuard` / `JwtStrategy` check of an access token cookie. */
  function authenticateAccess(accessToken: string): Promise<User> {
    const payload = jwtService.verify<JwtPayloadDto>(accessToken, { issuer: jwtConfiguration.issuer });

    return jwtStrategy.validate({ cookies: {} } as AuthRequest, payload);
  }

  function refreshJti(tokens: TokenPair): string {
    return jwtService.decode<JwtPayloadDto>(tokens.refreshToken).jti;
  }

  function familyId(tokens: TokenPair): string {
    const fid = jwtService.decode<JwtPayloadDto>(tokens.refreshToken).fid;

    if (!fid) {
      throw new Error('Refresh token without family.');
    }

    return fid;
  }

  function familyKeys(userId: string): Promise<string[]> {
    return redisClient.keys(CacheKeys.auth.refreshTokenFamily(userId, '*'));
  }

  /** Session exactly as written before token families existed: no `fid` claim, no family key, plain metadata. */
  async function signLegacySession(userId: string): Promise<TokenPair> {
    const user = await userRepository.findById(userId);

    if (!user) {
      throw new Error('Fixture user not found.');
    }

    const jti = randomUUID();
    const base = {
      sub: userId,
      email: user.email.value,
      status: user.status,
      credentialVersion: user.credentialVersion,
    };
    const accessToken = jwtService.sign({ ...base, jti: randomUUID() }, { issuer: jwtConfiguration.issuer });
    const refreshToken = jwtService.sign(
      { ...base, jti },
      { secret: jwtConfiguration.refreshSecret, issuer: jwtConfiguration.issuer, expiresIn: '7d' },
    );

    await redisClient.setex(
      CacheKeys.auth.refreshToken(userId, jti),
      refreshTtlSeconds,
      JSON.stringify(sessionMetadata),
    );
    await redisClient.sadd(CacheKeys.auth.userSessions(userId), jti);

    return { accessToken, refreshToken };
  }

  async function credentialVersionOf(userId: string): Promise<number | null> {
    const [row] = await dataSource.query<{ credential_version: number }[]>(
      'SELECT credential_version FROM users WHERE id = $1',
      [userId],
    );

    return row?.credential_version ?? null;
  }

  async function signIn(userId: string): Promise<TokenPair> {
    const user = await userRepository.findById(userId);

    if (!user) {
      throw new Error('Fixture user not found.');
    }

    return generateToken.execute({
      userId,
      email: user.email.value,
      status: user.status,
      credentialVersion: user.credentialVersion,
      sessionMetadata,
    });
  }

  async function createUser(): Promise<string> {
    const userId = randomUUID();
    const now = new Date();
    const user = User.reconstitute(
      {
        userName: null,
        firstName: 'Integration',
        lastName: 'Refresh',
        email: Email.reconstitute(`refresh-rotation-${userId}@example.com`),
        status: UserStatus.ACTIVE,
        avatarAssetId: null,
        authProviders: [],
        credentialVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      userId,
    );

    await userRepository.save(user);

    return userId;
  }
});
