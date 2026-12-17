import { AUTH_CONSTANTS } from '@/common/models/constants';
import { type SessionMetadata } from '@/common/models/interfaces';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { RedisService } from '@/database/redis/redis.service';
import { SessionConsumptionResult } from '@/modules/auth/domain/constants/session-consumption.constants';
import { CONSUME_REFRESH_SESSION_SCRIPT } from '@/modules/auth/infrastructure/cache/scripts/consume-refresh-session.script';
import { CREATE_REFRESH_SESSION_SCRIPT } from '@/modules/auth/infrastructure/cache/scripts/create-refresh-session.script';
import { REVOKE_REFRESH_SESSION_SCRIPT } from '@/modules/auth/infrastructure/cache/scripts/revoke-refresh-session.script';
import { RedisSessionRepository } from './redis-session.repository';

describe('RedisSessionRepository', () => {
  const userId = 'user-123';
  const ttlSeconds = 7 * 24 * 60 * 60;
  const baseMetadata: SessionMetadata = {
    browser: 'Chrome',
    os: 'Linux',
    device: 'Desktop',
    ip: '127.0.0.1',
    location: 'SP, BR',
    loginAt: '2026-12-17T12:00:00.000Z',
  };

  let redisClientMock: {
    eval: jest.Mock;
    get: jest.Mock;
    zrem: jest.Mock;
    zrange: jest.Mock;
    del: jest.Mock;
  };
  let redisServiceMock: {
    getClient: jest.Mock;
    del: jest.Mock;
    srem: jest.Mock;
    smembers: jest.Mock;
    mget: jest.Mock;
    exists: jest.Mock;
    setex: jest.Mock;
  };
  let repository: RedisSessionRepository;

  beforeEach(() => {
    redisClientMock = {
      eval: jest.fn(),
      get: jest.fn(),
      zrem: jest.fn().mockResolvedValue(1),
      zrange: jest.fn().mockResolvedValue([]),
      del: jest.fn().mockResolvedValue(1),
    };

    redisServiceMock = {
      getClient: jest.fn().mockReturnValue(redisClientMock),
      del: jest.fn().mockResolvedValue(undefined),
      srem: jest.fn().mockResolvedValue(1),
      smembers: jest.fn().mockResolvedValue([]),
      mget: jest.fn().mockResolvedValue([]),
      exists: jest.fn().mockResolvedValue(1),
      setex: jest.fn().mockResolvedValue('OK'),
    };

    repository = new RedisSessionRepository(redisServiceMock as unknown as RedisService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('createSession', () => {
    it('evaluates CREATE_REFRESH_SESSION_SCRIPT with versioned ZSET key, legacy SET key, parsed score and max cap', async () => {
      redisClientMock.eval.mockResolvedValue(0);

      await repository.createSession(userId, 'jti-1', 'fam-1', baseMetadata, ttlSeconds);

      expect(redisClientMock.eval).toHaveBeenCalledWith(
        CREATE_REFRESH_SESSION_SCRIPT,
        4,
        CacheKeys.auth.refreshToken(userId, 'jti-1'),
        CacheKeys.auth.userSessionsV2(userId),
        CacheKeys.auth.refreshTokenFamily(userId, 'fam-1'),
        CacheKeys.auth.userSessions(userId),
        'jti-1',
        Date.parse(baseMetadata.loginAt),
        ttlSeconds,
        JSON.stringify({ ...baseMetadata, familyId: 'fam-1' }),
        AUTH_CONSTANTS.sessions.maxActivePerUser,
        CacheKeys.auth.refreshTokenPrefix(userId),
        CacheKeys.auth.refreshTokenFamilyPrefix(userId),
      );
    });

    it('falls back to Date.now() when metadata.loginAt cannot be parsed', async () => {
      const fixedNow = 1_765_980_000_000;
      jest.spyOn(Date, 'now').mockReturnValue(fixedNow);
      redisClientMock.eval.mockResolvedValue(0);

      await repository.createSession(userId, 'jti-2', 'fam-2', { ...baseMetadata, loginAt: 'not-a-date' }, ttlSeconds);

      expect(redisClientMock.eval).toHaveBeenCalledWith(
        CREATE_REFRESH_SESSION_SCRIPT,
        4,
        CacheKeys.auth.refreshToken(userId, 'jti-2'),
        CacheKeys.auth.userSessionsV2(userId),
        CacheKeys.auth.refreshTokenFamily(userId, 'fam-2'),
        CacheKeys.auth.userSessions(userId),
        'jti-2',
        fixedNow,
        ttlSeconds,
        JSON.stringify({ ...baseMetadata, loginAt: 'not-a-date', familyId: 'fam-2' }),
        AUTH_CONSTANTS.sessions.maxActivePerUser,
        CacheKeys.auth.refreshTokenPrefix(userId),
        CacheKeys.auth.refreshTokenFamilyPrefix(userId),
      );
    });
  });

  describe('rotateSession', () => {
    it('evaluates CONSUME_REFRESH_SESSION_SCRIPT with 5 keys and fallback score in FAMILY mode', async () => {
      redisClientMock.eval.mockResolvedValue(1);

      const result = await repository.rotateSession({
        userId,
        previousJti: 'jti-old',
        newJti: 'jti-new',
        familyId: 'fam-1',
        legacyToken: false,
        metadata: baseMetadata,
        ttlSeconds,
      });

      expect(result).toBe(SessionConsumptionResult.CONSUMED);
      expect(redisClientMock.eval).toHaveBeenCalledWith(
        CONSUME_REFRESH_SESSION_SCRIPT,
        5,
        CacheKeys.auth.refreshToken(userId, 'jti-old'),
        CacheKeys.auth.userSessionsV2(userId),
        CacheKeys.auth.refreshTokenFamily(userId, 'fam-1'),
        CacheKeys.auth.refreshToken(userId, 'jti-new'),
        CacheKeys.auth.userSessions(userId),
        'jti-old',
        'jti-new',
        ttlSeconds,
        JSON.stringify({ ...baseMetadata, familyId: 'fam-1' }),
        'FAMILY',
        Date.parse(baseMetadata.loginAt),
      );
    });

    it('uses LEGACY mode and maps 0, 2 and invalid responses properly', async () => {
      redisClientMock.eval.mockResolvedValueOnce(0).mockResolvedValueOnce(2).mockResolvedValueOnce(99);

      const input = {
        userId,
        previousJti: 'jti-old',
        newJti: 'jti-new',
        familyId: 'fam-new',
        legacyToken: true,
        metadata: baseMetadata,
        ttlSeconds,
      };

      await expect(repository.rotateSession(input)).resolves.toBe(SessionConsumptionResult.NOT_FOUND);
      expect(redisClientMock.eval).toHaveBeenLastCalledWith(
        CONSUME_REFRESH_SESSION_SCRIPT,
        5,
        CacheKeys.auth.refreshToken(userId, 'jti-old'),
        CacheKeys.auth.userSessionsV2(userId),
        CacheKeys.auth.refreshTokenFamily(userId, 'fam-new'),
        CacheKeys.auth.refreshToken(userId, 'jti-new'),
        CacheKeys.auth.userSessions(userId),
        'jti-old',
        'jti-new',
        ttlSeconds,
        JSON.stringify({ ...baseMetadata, familyId: 'fam-new' }),
        'LEGACY',
        Date.parse(baseMetadata.loginAt),
      );

      await expect(repository.rotateSession(input)).resolves.toBe(SessionConsumptionResult.REPLAYED);
      await expect(repository.rotateSession(input)).rejects.toThrow(
        'Invalid refresh session rotation result from Redis.',
      );
    });
  });

  describe('revokeSession', () => {
    it('evaluates REVOKE_REFRESH_SESSION_SCRIPT with both v2 ZSET and legacy SET when familyId exists', async () => {
      redisClientMock.get.mockResolvedValue(JSON.stringify({ ...baseMetadata, familyId: 'fam-1' }));
      redisClientMock.eval.mockResolvedValue(1);

      await repository.revokeSession(userId, 'jti-1');

      expect(redisClientMock.eval).toHaveBeenCalledWith(
        REVOKE_REFRESH_SESSION_SCRIPT,
        4,
        CacheKeys.auth.refreshToken(userId, 'jti-1'),
        CacheKeys.auth.userSessionsV2(userId),
        CacheKeys.auth.refreshTokenFamily(userId, 'fam-1'),
        CacheKeys.auth.userSessions(userId),
        'jti-1',
      );
    });

    it('removes rt key, v2 ZSET member and legacy SET member when session has no familyId', async () => {
      redisClientMock.get.mockResolvedValue(JSON.stringify(baseMetadata));

      await repository.revokeSession(userId, 'jti-legacy');

      expect(redisClientMock.eval).not.toHaveBeenCalled();
      expect(redisServiceMock.del).toHaveBeenCalledWith(CacheKeys.auth.refreshToken(userId, 'jti-legacy'));
      expect(redisClientMock.zrem).toHaveBeenCalledWith(CacheKeys.auth.userSessionsV2(userId), 'jti-legacy');
      expect(redisServiceMock.srem).toHaveBeenCalledWith(CacheKeys.auth.userSessions(userId), 'jti-legacy');
    });
  });

  describe('revokeAllSessions', () => {
    it('returns early when neither v2 nor legacy index has entries', async () => {
      await repository.revokeAllSessions(userId);

      expect(redisServiceMock.mget).not.toHaveBeenCalled();
      expect(redisClientMock.del).not.toHaveBeenCalled();
    });

    it('deduplicates v2 and legacy jtis and deletes all rt, family, v2 and legacy keys', async () => {
      redisClientMock.zrange.mockResolvedValue(['jti-1', 'jti-shared']);
      redisServiceMock.smembers.mockResolvedValue(['jti-shared', 'jti-legacy']);
      redisServiceMock.mget.mockResolvedValue([
        JSON.stringify({ ...baseMetadata, familyId: 'fam-1' }),
        JSON.stringify({ ...baseMetadata, familyId: 'fam-shared' }),
        JSON.stringify(baseMetadata),
      ]);

      await repository.revokeAllSessions(userId);

      expect(redisServiceMock.mget).toHaveBeenCalledWith(
        CacheKeys.auth.refreshToken(userId, 'jti-1'),
        CacheKeys.auth.refreshToken(userId, 'jti-shared'),
        CacheKeys.auth.refreshToken(userId, 'jti-legacy'),
      );
      expect(redisClientMock.del).toHaveBeenCalledWith(
        CacheKeys.auth.refreshToken(userId, 'jti-1'),
        CacheKeys.auth.refreshToken(userId, 'jti-shared'),
        CacheKeys.auth.refreshToken(userId, 'jti-legacy'),
        CacheKeys.auth.refreshTokenFamily(userId, 'fam-1'),
        CacheKeys.auth.refreshTokenFamily(userId, 'fam-shared'),
        CacheKeys.auth.userSessionsV2(userId),
        CacheKeys.auth.userSessions(userId),
      );
    });
  });

  describe('getActiveSessions', () => {
    it('returns an empty array when both indexes are empty', async () => {
      await expect(repository.getActiveSessions(userId, 'jti-1')).resolves.toEqual([]);
      expect(redisServiceMock.mget).not.toHaveBeenCalled();
    });

    it('merges v2 and legacy sessions without duplicates and prunes stale entries from their respective indexes', async () => {
      redisClientMock.zrange.mockResolvedValue(['jti-v2-live', 'jti-v2-stale', 'jti-both-stale']);
      redisServiceMock.smembers.mockResolvedValue(['jti-legacy-live', 'jti-legacy-stale', 'jti-both-stale']);
      redisServiceMock.mget.mockResolvedValue([
        JSON.stringify({ ...baseMetadata, familyId: 'fam-v2' }),
        null,
        '{corrupt-json',
        JSON.stringify({ ...baseMetadata, browser: 'Firefox' }),
        null,
      ]);

      const sessions = await repository.getActiveSessions(userId, 'jti-legacy-live');

      expect(sessions).toEqual([
        { jti: 'jti-v2-live', isCurrent: false, ...baseMetadata },
        { jti: 'jti-legacy-live', isCurrent: true, ...baseMetadata, browser: 'Firefox' },
      ]);
      expect(redisClientMock.zrem).toHaveBeenCalledWith(
        CacheKeys.auth.userSessionsV2(userId),
        'jti-v2-stale',
        'jti-both-stale',
      );
      expect(redisServiceMock.srem).toHaveBeenCalledWith(
        CacheKeys.auth.userSessions(userId),
        'jti-both-stale',
        'jti-legacy-stale',
      );
    });
  });
});
