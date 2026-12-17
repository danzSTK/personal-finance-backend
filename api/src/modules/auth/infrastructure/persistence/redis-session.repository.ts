import { Injectable } from '@nestjs/common';
import { AUTH_CONSTANTS } from '@/common/models/constants';
import { type ActiveSession, type SessionMetadata } from '@/common/models/interfaces';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { RedisService } from '@/database/redis/redis.service';
import { SessionConsumptionResult } from '@/modules/auth/domain/constants/session-consumption.constants';
import {
  ISessionRepository,
  type RotateSessionInput,
} from '@/modules/auth/domain/repositories/session.repository.interface';
import { CONSUME_REFRESH_SESSION_SCRIPT } from '@/modules/auth/infrastructure/cache/scripts/consume-refresh-session.script';
import { CREATE_REFRESH_SESSION_SCRIPT } from '@/modules/auth/infrastructure/cache/scripts/create-refresh-session.script';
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
    await this.redis
      .getClient()
      .eval(
        CREATE_REFRESH_SESSION_SCRIPT,
        4,
        CacheKeys.auth.refreshToken(userId, jti),
        CacheKeys.auth.userSessionsV2(userId),
        CacheKeys.auth.refreshTokenFamily(userId, familyId),
        CacheKeys.auth.userSessions(userId),
        jti,
        this.resolveLoginAtScore(metadata.loginAt),
        ttlSeconds,
        this.serializeSession(metadata, familyId),
        AUTH_CONSTANTS.sessions.maxActivePerUser,
        CacheKeys.auth.refreshTokenPrefix(userId),
        CacheKeys.auth.refreshTokenFamilyPrefix(userId),
      );
  }

  async rotateSession(input: RotateSessionInput): Promise<SessionConsumptionResult> {
    const { userId, previousJti, newJti, familyId, legacyToken, metadata, ttlSeconds } = input;

    const rawResult = await this.redis
      .getClient()
      .eval(
        CONSUME_REFRESH_SESSION_SCRIPT,
        5,
        CacheKeys.auth.refreshToken(userId, previousJti),
        CacheKeys.auth.userSessionsV2(userId),
        CacheKeys.auth.refreshTokenFamily(userId, familyId),
        CacheKeys.auth.refreshToken(userId, newJti),
        CacheKeys.auth.userSessions(userId),
        previousJti,
        newJti,
        ttlSeconds,
        this.serializeSession(metadata, familyId),
        legacyToken ? REFRESH_ROTATION_MODE.LEGACY : REFRESH_ROTATION_MODE.FAMILY,
        this.resolveLoginAtScore(metadata.loginAt),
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
    const sessionsV2Key = CacheKeys.auth.userSessionsV2(userId);
    const legacySessionsKey = CacheKeys.auth.userSessions(userId);
    const client = this.redis.getClient();
    const stored = this.parseSession(await client.get(rtKey));

    if (!stored?.familyId) {
      await Promise.all([
        this.redis.del(rtKey),
        client.zrem(sessionsV2Key, jti),
        this.redis.srem(legacySessionsKey, jti),
      ]);
      return;
    }

    await client.eval(
      REVOKE_REFRESH_SESSION_SCRIPT,
      4,
      rtKey,
      sessionsV2Key,
      CacheKeys.auth.refreshTokenFamily(userId, stored.familyId),
      legacySessionsKey,
      jti,
    );
  }

  async revokeAllSessions(userId: string): Promise<void> {
    const sessionsV2Key = CacheKeys.auth.userSessionsV2(userId);
    const legacySessionsKey = CacheKeys.auth.userSessions(userId);
    const client = this.redis.getClient();
    const [v2Jtis, legacyJtis] = await Promise.all([
      client.zrange(sessionsV2Key, 0, -1),
      this.redis.smembers(legacySessionsKey),
    ]);
    const jtis = Array.from(new Set([...v2Jtis, ...legacyJtis]));

    if (jtis.length === 0) {
      return;
    }

    const rtKeys = jtis.map(jti => CacheKeys.auth.refreshToken(userId, jti));
    const storedSessions = await this.redis.mget(...rtKeys);
    const familyKeys = storedSessions.flatMap(raw => {
      const familyId = this.parseSession(raw)?.familyId;

      return familyId ? [CacheKeys.auth.refreshTokenFamily(userId, familyId)] : [];
    });

    await client.del(...rtKeys, ...familyKeys, sessionsV2Key, legacySessionsKey);
  }

  async getActiveSessions(userId: string, currentSessionJti: string): Promise<ActiveSession[]> {
    const sessionsV2Key = CacheKeys.auth.userSessionsV2(userId);
    const legacySessionsKey = CacheKeys.auth.userSessions(userId);
    const client = this.redis.getClient();
    const [v2Jtis, legacyJtis] = await Promise.all([
      client.zrange(sessionsV2Key, 0, -1),
      this.redis.smembers(legacySessionsKey),
    ]);

    const v2Set = new Set(v2Jtis);
    const legacySet = new Set(legacyJtis);
    const jtis = Array.from(new Set([...v2Jtis, ...legacyJtis]));

    if (jtis.length === 0) return [];

    const rtKeys = jtis.map(jti => CacheKeys.auth.refreshToken(userId, jti));
    const sessionsData = await this.redis.mget(...rtKeys);

    const staleV2Jtis: string[] = [];
    const staleLegacyJtis: string[] = [];

    const sessions = sessionsData
      .map((data, index) => {
        const jti = jtis[index];
        const stored = this.parseSession(data);

        if (!stored) {
          if (v2Set.has(jti)) {
            staleV2Jtis.push(jti);
          }

          if (legacySet.has(jti)) {
            staleLegacyJtis.push(jti);
          }

          return null;
        }

        return {
          jti,
          isCurrent: jti === currentSessionJti,
          ...stored.metadata,
        };
      })
      .filter((session): session is ActiveSession => session !== null);

    const cleanupTasks: Promise<unknown>[] = [];

    if (staleV2Jtis.length > 0) {
      cleanupTasks.push(client.zrem(sessionsV2Key, ...staleV2Jtis));
    }

    if (staleLegacyJtis.length > 0) {
      cleanupTasks.push(this.redis.srem(legacySessionsKey, ...staleLegacyJtis));
    }

    if (cleanupTasks.length > 0) {
      await Promise.all(cleanupTasks);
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

  private resolveLoginAtScore(loginAt: string): number {
    const parsed = Date.parse(loginAt);

    return Number.isFinite(parsed) ? parsed : Date.now();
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
}
