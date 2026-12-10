import { Injectable } from '@nestjs/common';
import { type ActiveSession, type SessionMetadata } from '@/common/models/interfaces';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { RedisService } from '@/database/redis/redis.service';
import { SessionConsumptionResult } from '@/modules/auth/domain/constants/session-consumption.constants';
import {
  ISessionRepository,
  type RotateSessionInput,
} from '@/modules/auth/domain/repositories/session.repository.interface';
import { CONSUME_REFRESH_SESSION_SCRIPT } from '@/modules/auth/infrastructure/cache/scripts/consume-refresh-session.script';
import { REVOKE_REFRESH_SESSION_SCRIPT } from '@/modules/auth/infrastructure/cache/scripts/revoke-refresh-session.script';

const REFRESH_ROTATION_MODE = {
  FAMILY: 'FAMILY',
  LEGACY: 'LEGACY',
} as const;

interface StoredSession extends SessionMetadata {
  /** Absent on sessions created before token families existed. */
  familyId?: string;
}

@Injectable()
export class RedisSessionRepository implements ISessionRepository {
  constructor(private readonly redis: RedisService) {}

  async createSession(
    userId: string,
    jti: string,
    familyId: string,
    metadata: SessionMetadata,
    ttlSeconds: number,
  ): Promise<void> {
    const sessionKey = CacheKeys.auth.userSessions(userId);

    const results = await this.redis
      .getClient()
      .multi()
      .setex(CacheKeys.auth.refreshToken(userId, jti), ttlSeconds, this.serializeSession(metadata, familyId))
      .sadd(sessionKey, jti)
      .expire(sessionKey, ttlSeconds)
      .setex(CacheKeys.auth.refreshTokenFamily(userId, familyId), ttlSeconds, jti)
      .exec();

    this.assertTransactionSucceeded(results);
  }

  async rotateSession(input: RotateSessionInput): Promise<SessionConsumptionResult> {
    const { userId, previousJti, newJti, familyId, legacyToken, metadata, ttlSeconds } = input;

    const rawResult = await this.redis
      .getClient()
      .eval(
        CONSUME_REFRESH_SESSION_SCRIPT,
        4,
        CacheKeys.auth.refreshToken(userId, previousJti),
        CacheKeys.auth.userSessions(userId),
        CacheKeys.auth.refreshTokenFamily(userId, familyId),
        CacheKeys.auth.refreshToken(userId, newJti),
        previousJti,
        newJti,
        ttlSeconds,
        this.serializeSession(metadata, familyId),
        legacyToken ? REFRESH_ROTATION_MODE.LEGACY : REFRESH_ROTATION_MODE.FAMILY,
      );

    switch (rawResult) {
      case 0:
        return SessionConsumptionResult.NOT_FOUND;
      case 1:
        return SessionConsumptionResult.CONSUMED;
      case 2:
        return SessionConsumptionResult.REPLAYED;
      default:
        throw new Error('Invalid refresh session rotation result from Redis.');
    }
  }

  async revokeSession(userId: string, jti: string): Promise<void> {
    const rtKey = CacheKeys.auth.refreshToken(userId, jti);
    const sessionKey = CacheKeys.auth.userSessions(userId);
    const stored = this.parseSession(await this.redis.getClient().get(rtKey));

    if (!stored?.familyId) {
      await Promise.all([this.redis.del(rtKey), this.redis.srem(sessionKey, jti)]);
      return;
    }

    await this.redis
      .getClient()
      .eval(
        REVOKE_REFRESH_SESSION_SCRIPT,
        3,
        rtKey,
        sessionKey,
        CacheKeys.auth.refreshTokenFamily(userId, stored.familyId),
        jti,
      );
  }

  async revokeAllSessions(userId: string): Promise<void> {
    const sessionKey = CacheKeys.auth.userSessions(userId);
    const jtis = await this.redis.smembers(sessionKey);

    if (jtis.length === 0) {
      return;
    }

    const rtKeys = jtis.map(jti => CacheKeys.auth.refreshToken(userId, jti));
    const storedSessions = await this.redis.mget(...rtKeys);
    const familyKeys = storedSessions.flatMap(raw => {
      const familyId = this.parseSession(raw)?.familyId;

      return familyId ? [CacheKeys.auth.refreshTokenFamily(userId, familyId)] : [];
    });

    await this.redis.getClient().del(...rtKeys, ...familyKeys, sessionKey);
  }

  async getActiveSessions(userId: string, currentSessionJti: string): Promise<ActiveSession[]> {
    const sessionKey = CacheKeys.auth.userSessions(userId);
    const jtis = await this.redis.smembers(sessionKey);

    if (jtis.length === 0) return [];

    const rtKeys = jtis.map(jti => CacheKeys.auth.refreshToken(userId, jti));
    const sessionsData = await this.redis.mget(...rtKeys);

    const staleJtis: string[] = [];

    const sessions = sessionsData
      .map((data, index) => {
        const stored = this.parseSession(data);

        if (!stored) {
          staleJtis.push(jtis[index]);
          return null;
        }

        return {
          jti: jtis[index],
          isCurrent: jtis[index] === currentSessionJti,
          ...stored.metadata,
        };
      })
      .filter((session): session is ActiveSession => session !== null);

    if (staleJtis.length > 0) {
      await this.redis.srem(sessionKey, ...staleJtis);
    }

    return sessions;
  }

  async sessionExists(userId: string, jti: string): Promise<boolean> {
    const rtKey = CacheKeys.auth.refreshToken(userId, jti);
    const result = await this.redis.exists(rtKey);
    return result > 0;
  }

  async blacklistAccessToken(jti: string, ttlSeconds: number): Promise<void> {
    const blacklistKey = CacheKeys.auth.blackList(jti);
    await this.redis.setex(blacklistKey, ttlSeconds, '1');
  }

  async isAccessTokenBlacklisted(jti: string): Promise<boolean> {
    const blacklistKey = CacheKeys.auth.blackList(jti);
    const result = await this.redis.exists(blacklistKey);
    return result > 0;
  }

  private serializeSession(metadata: SessionMetadata, familyId: string): string {
    const stored: StoredSession = { ...metadata, familyId };

    return JSON.stringify(stored);
  }

  /** Splits the stored value into public metadata and family; `null` when absent or corrupt. */
  private parseSession(raw: string | null): { metadata: SessionMetadata; familyId: string | null } | null {
    if (!raw) {
      return null;
    }

    try {
      const { familyId, ...metadata } = JSON.parse(raw) as StoredSession;

      return { metadata, familyId: familyId ?? null };
    } catch {
      return null;
    }
  }

  private assertTransactionSucceeded(results: [Error | null, unknown][] | null): void {
    const failure = results?.find(([error]) => error !== null);

    if (!results || failure) {
      throw failure?.[0] ?? new Error('Redis transaction was discarded.');
    }
  }
}
