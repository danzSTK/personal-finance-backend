import { AUTH_CONSTANTS } from '@/common/models/constants';
import { type SessionMetadata } from '@/common/models/interfaces';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { RedisService } from '@/database/redis/redis.service';
import { SessionConsumptionResult } from '@/modules/auth/domain/constants/session-consumption.constants';
import { RedisSessionRepository } from '@/modules/auth/infrastructure/persistence/redis-session.repository';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';

describe('Session limit per user Redis integration', () => {
  const password = 'session-limit-integration';
  const ttlSeconds = 7 * 24 * 60 * 60;
  const maxSessions = AUTH_CONSTANTS.sessions.maxActivePerUser;

  let container: StartedRedisContainer | undefined;
  let client: Redis | undefined;
  let redisService: RedisService;
  let repository: RedisSessionRepository;

  const metadataAt = (offsetMs: number, browser = 'Chrome'): SessionMetadata => ({
    browser,
    os: 'Linux',
    device: 'Integration',
    ip: '127.0.0.1',
    location: 'Integration',
    loginAt: new Date(1_765_980_000_000 + offsetMs).toISOString(),
  });

  beforeAll(async () => {
    container = await new RedisContainer('redis:7-alpine').withPassword(password).start();
    client = new Redis({
      host: container.getHost(),
      port: container.getPort(),
      password,
      maxRetriesPerRequest: 1,
    });
    redisService = new RedisService(client);
    repository = new RedisSessionRepository(redisService);
  });

  afterAll(async () => {
    if (redisService) {
      await redisService.onApplicationShutdown();
    }

    await container?.stop();
  });

  beforeEach(async () => {
    await client!.flushdb();
  });

  it('caps sequential logins at maxActivePerUser, evicting the oldest session and its family (NOT_FOUND on reuse)', async () => {
    const userId = randomUUID();
    const created: Array<{ jti: string; familyId: string }> = [];

    for (let index = 0; index < maxSessions + 1; index += 1) {
      const jti = `seq-jti-${String(index).padStart(2, '0')}`;
      const familyId = `seq-fam-${String(index).padStart(2, '0')}`;
      created.push({ jti, familyId });
      await repository.createSession(userId, jti, familyId, metadataAt(index * 1_000), ttlSeconds);
    }

    const evicted = created[0];
    const newest = created[created.length - 1];

    await expect(client!.zcard(CacheKeys.auth.userSessionsV2(userId))).resolves.toBe(maxSessions);
    await expect(client!.exists(CacheKeys.auth.refreshToken(userId, evicted.jti))).resolves.toBe(0);
    await expect(client!.exists(CacheKeys.auth.refreshTokenFamily(userId, evicted.familyId))).resolves.toBe(0);
    await expect(client!.keys(CacheKeys.auth.refreshToken(userId, '*'))).resolves.toHaveLength(maxSessions);
    await expect(client!.keys(CacheKeys.auth.refreshTokenFamily(userId, '*'))).resolves.toHaveLength(maxSessions);

    // Presenting an evicted token must result in NOT_FOUND (plain 401), never REPLAYED (hijacking).
    await expect(
      repository.rotateSession({
        userId,
        previousJti: evicted.jti,
        newJti: randomUUID(),
        familyId: evicted.familyId,
        legacyToken: false,
        metadata: metadataAt(99_000),
        ttlSeconds,
      }),
    ).resolves.toBe(SessionConsumptionResult.NOT_FOUND);

    const active = await repository.getActiveSessions(userId, newest.jti);

    expect(active).toHaveLength(maxSessions);
    expect(active.map(session => session.jti)).toEqual(created.slice(1).map(item => item.jti));
    expect(active.filter(session => session.isCurrent).map(session => session.jti)).toEqual([newest.jti]);
  });

  it('enforces the cap atomically across 15 concurrent logins for the same user', async () => {
    const userId = randomUUID();
    const sharedMetadata = metadataAt(0);

    await Promise.all(
      Array.from({ length: maxSessions + 5 }, (_, index) =>
        repository.createSession(
          userId,
          `concurrent-jti-${String(index).padStart(2, '0')}-${randomUUID()}`,
          randomUUID(),
          sharedMetadata,
          ttlSeconds,
        ),
      ),
    );

    await expect(client!.zcard(CacheKeys.auth.userSessionsV2(userId))).resolves.toBe(maxSessions);
    await expect(client!.keys(CacheKeys.auth.refreshToken(userId, '*'))).resolves.toHaveLength(maxSessions);
    await expect(client!.keys(CacheKeys.auth.refreshTokenFamily(userId, '*'))).resolves.toHaveLength(maxSessions);
    await expect(repository.getActiveSessions(userId, 'none')).resolves.toHaveLength(maxSessions);
  });

  it('never evicts the newly created session on same-millisecond timestamp ties', async () => {
    const userId = randomUUID();
    const sameMoment = metadataAt(0);

    for (let index = 0; index < maxSessions; index += 1) {
      await repository.createSession(
        userId,
        `zzzz-${String(index).padStart(2, '0')}`,
        `fam-${index}`,
        sameMoment,
        ttlSeconds,
      );
    }

    await repository.createSession(userId, '0000-newest', 'fam-newest', sameMoment, ttlSeconds);

    const members = await client!.zrange(CacheKeys.auth.userSessionsV2(userId), 0, -1);

    expect(members).toHaveLength(maxSessions);
    expect(members).toContain('0000-newest');
    expect(members).not.toContain('zzzz-00');
    await expect(client!.exists(CacheKeys.auth.refreshToken(userId, '0000-newest'))).resolves.toBe(1);
    await expect(client!.exists(CacheKeys.auth.refreshToken(userId, 'zzzz-00'))).resolves.toBe(0);
    await expect(client!.exists(CacheKeys.auth.refreshTokenFamily(userId, 'fam-0'))).resolves.toBe(0);
  });

  it('prunes expired/orphan ZSET entries before applying the cap so live sessions are preserved', async () => {
    const userId = randomUUID();

    for (let index = 0; index < maxSessions; index += 1) {
      await repository.createSession(
        userId,
        `orphan-test-${String(index).padStart(2, '0')}`,
        `orphan-fam-${index}`,
        metadataAt(index * 1_000),
        ttlSeconds,
      );
    }

    // Simulate 3 expired sessions whose rt keys disappeared via TTL while remaining in the ZSET.
    await client!.del(
      CacheKeys.auth.refreshToken(userId, 'orphan-test-00'),
      CacheKeys.auth.refreshToken(userId, 'orphan-test-01'),
      CacheKeys.auth.refreshToken(userId, 'orphan-test-02'),
    );

    await repository.createSession(userId, 'fresh-jti', 'fresh-fam', metadataAt(50_000), ttlSeconds);

    const members = await client!.zrange(CacheKeys.auth.userSessionsV2(userId), 0, -1);

    expect(members).toHaveLength(maxSessions - 3 + 1);
    expect(members).not.toContain('orphan-test-00');
    expect(members).not.toContain('orphan-test-01');
    expect(members).not.toContain('orphan-test-02');
    expect(members).toContain('orphan-test-03');
    expect(members).toContain('fresh-jti');
  });

  it('preserves the original loginAt ZSET score across refresh rotations without evicting another session', async () => {
    const userId = randomUUID();
    const oldestMetadata = metadataAt(1_000);

    for (let index = 0; index < maxSessions; index += 1) {
      await repository.createSession(
        userId,
        `rot-jti-${String(index).padStart(2, '0')}`,
        `rot-fam-${String(index).padStart(2, '0')}`,
        metadataAt((index + 1) * 1_000),
        ttlSeconds,
      );
    }

    const rotatedJti = 'rot-jti-00-rotated';
    const rotationResult = await repository.rotateSession({
      userId,
      previousJti: 'rot-jti-00',
      newJti: rotatedJti,
      familyId: 'rot-fam-00',
      legacyToken: false,
      metadata: metadataAt(900_000),
      ttlSeconds,
    });

    expect(rotationResult).toBe(SessionConsumptionResult.CONSUMED);
    await expect(client!.zcard(CacheKeys.auth.userSessionsV2(userId))).resolves.toBe(maxSessions);
    await expect(client!.zscore(CacheKeys.auth.userSessionsV2(userId), rotatedJti)).resolves.toBe(
      String(Date.parse(oldestMetadata.loginAt)),
    );

    // Next new login must still evict the rotated oldest session because its original score was preserved.
    await repository.createSession(userId, 'rot-jti-new', 'rot-fam-new', metadataAt(950_000), ttlSeconds);

    await expect(client!.exists(CacheKeys.auth.refreshToken(userId, rotatedJti))).resolves.toBe(0);
    await expect(client!.exists(CacheKeys.auth.refreshTokenFamily(userId, 'rot-fam-00'))).resolves.toBe(0);
    await expect(client!.exists(CacheKeys.auth.refreshToken(userId, 'rot-jti-01'))).resolves.toBe(1);
  });

  it('maintains DB-COMPAT-007 with legacy SET sessions (listing, rotation migration, cap eviction, revocation) without WRONGTYPE', async () => {
    const userId = randomUUID();
    const legacyKey = CacheKeys.auth.userSessions(userId);
    const v2Key = CacheKeys.auth.userSessionsV2(userId);

    // Seed 2 legacy sessions directly into SET auth:sessions:{userId}:
    // one without familyId (pre-families) and one with familyId (code N).
    await client!.setex(
      CacheKeys.auth.refreshToken(userId, 'legacy-no-family'),
      ttlSeconds,
      JSON.stringify(metadataAt(100, 'Safari')),
    );
    await client!.setex(
      CacheKeys.auth.refreshToken(userId, 'legacy-with-family'),
      ttlSeconds,
      JSON.stringify({ ...metadataAt(200, 'Firefox'), familyId: 'legacy-fam' }),
    );
    await client!.setex(CacheKeys.auth.refreshTokenFamily(userId, 'legacy-fam'), ttlSeconds, 'legacy-with-family');
    await client!.sadd(legacyKey, 'legacy-no-family', 'legacy-with-family');

    await expect(client!.type(legacyKey)).resolves.toBe('set');

    const listed = await repository.getActiveSessions(userId, 'legacy-with-family');
    expect(listed).toHaveLength(2);
    expect(listed.find(session => session.jti === 'legacy-with-family')?.isCurrent).toBe(true);

    // Rotating a legacy session migrates it into ZSET v2 and removes it from legacy SET.
    const rotateOutcome = await repository.rotateSession({
      userId,
      previousJti: 'legacy-with-family',
      newJti: 'migrated-jti',
      familyId: 'legacy-fam',
      legacyToken: false,
      metadata: metadataAt(300, 'Firefox'),
      ttlSeconds,
    });

    expect(rotateOutcome).toBe(SessionConsumptionResult.CONSUMED);
    await expect(client!.sismember(legacyKey, 'legacy-with-family')).resolves.toBe(0);
    await expect(client!.zscore(v2Key, 'migrated-jti')).resolves.toBe(String(Date.parse(metadataAt(300).loginAt)));
    await expect(client!.type(legacyKey)).resolves.toBe('set');

    // Fill remaining slots up to maxSessions + 1 so the remaining legacy session (without familyId) is evicted first.
    for (let index = 0; index < maxSessions - 1; index += 1) {
      await repository.createSession(
        userId,
        `v2-fill-${index}`,
        `v2-fill-fam-${index}`,
        metadataAt(1_000 + index * 1_000),
        ttlSeconds,
      );
    }

    await expect(client!.exists(CacheKeys.auth.refreshToken(userId, 'legacy-no-family'))).resolves.toBe(0);
    await expect(client!.smembers(legacyKey)).resolves.toEqual([]);
    await expect(client!.zcard(v2Key)).resolves.toBe(maxSessions);
    await expect(client!.type(legacyKey)).resolves.toBe('none');

    // Re-seed a legacy session and verify revokeSession and revokeAllSessions clean both indexes.
    await client!.setex(
      CacheKeys.auth.refreshToken(userId, 'legacy-revoke-me'),
      ttlSeconds,
      JSON.stringify({ ...metadataAt(50), familyId: 'legacy-revoke-fam' }),
    );
    await client!.setex(CacheKeys.auth.refreshTokenFamily(userId, 'legacy-revoke-fam'), ttlSeconds, 'legacy-revoke-me');
    await client!.sadd(legacyKey, 'legacy-revoke-me');

    await repository.revokeSession(userId, 'legacy-revoke-me');
    await expect(client!.sismember(legacyKey, 'legacy-revoke-me')).resolves.toBe(0);
    await expect(client!.exists(CacheKeys.auth.refreshTokenFamily(userId, 'legacy-revoke-fam'))).resolves.toBe(0);

    await client!.setex(
      CacheKeys.auth.refreshToken(userId, 'legacy-revoke-all'),
      ttlSeconds,
      JSON.stringify(metadataAt(60)),
    );
    await client!.sadd(legacyKey, 'legacy-revoke-all');

    await repository.revokeAllSessions(userId);
    await expect(client!.zcard(v2Key)).resolves.toBe(0);
    await expect(client!.smembers(legacyKey)).resolves.toEqual([]);
    await expect(client!.keys(CacheKeys.auth.refreshToken(userId, '*'))).resolves.toEqual([]);
  });

  it('safely evicts an oldest session even if its Redis payload contains corrupt JSON', async () => {
    const userId = randomUUID();

    for (let index = 0; index < maxSessions; index += 1) {
      await repository.createSession(
        userId,
        `corrupt-jti-${String(index).padStart(2, '0')}`,
        `corrupt-fam-${index}`,
        metadataAt(index * 1_000),
        ttlSeconds,
      );
    }

    await client!.setex(CacheKeys.auth.refreshToken(userId, 'corrupt-jti-00'), ttlSeconds, '{not-valid-json');

    await expect(
      repository.createSession(userId, 'corrupt-jti-new', 'corrupt-fam-new', metadataAt(99_000), ttlSeconds),
    ).resolves.toBeUndefined();

    await expect(client!.zcard(CacheKeys.auth.userSessionsV2(userId))).resolves.toBe(maxSessions);
    await expect(client!.exists(CacheKeys.auth.refreshToken(userId, 'corrupt-jti-00'))).resolves.toBe(0);
    await expect(client!.exists(CacheKeys.auth.refreshToken(userId, 'corrupt-jti-new'))).resolves.toBe(1);
  });
});
