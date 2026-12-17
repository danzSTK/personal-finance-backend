import { ActiveSession, SessionMetadata } from '@/common/models/interfaces';
import { type SessionConsumptionResult } from '../constants/session-consumption.constants';

export interface RotateSessionInput {
  userId: string;
  previousJti: string;
  newJti: string;
  /** Family of the new token. Equals the presented token's family, or a fresh one for a legacy token. */
  familyId: string;
  /** True when the presented token predates token families (no `fid` claim): rotation is decided by its session. */
  legacyToken: boolean;
  metadata: SessionMetadata;
  ttlSeconds: number;
}

export abstract class ISessionRepository {
  /** Starts a session and the token family it belongs to (one family per login). */
  abstract createSession(
    userId: string,
    jti: string,
    familyId: string,
    metadata: SessionMetadata,
    ttlSeconds: number,
  ): Promise<void>;

  /**
   * Atomically rotates the session of a refresh token: the family must still point at the presented jti, the
   * previous session is removed and the new session becomes the family's only live token. A presented jti that
   * is no longer the family's current one is reported as `REPLAYED`; a missing family (or, for legacy tokens,
   * a missing session) as `NOT_FOUND`. Nothing is written unless the result is `CONSUMED`.
   */
  abstract rotateSession(input: RotateSessionInput): Promise<SessionConsumptionResult>;

  abstract revokeSession(userId: string, jti: string): Promise<void>;

  abstract revokeAllSessions(userId: string): Promise<void>;

  abstract getActiveSessions(userId: string, currentSessionJti: string): Promise<ActiveSession[]>;

  abstract sessionExists(userId: string, jti: string): Promise<boolean>;

  abstract blacklistAccessToken(jti: string, ttlSeconds: number): Promise<void>;

  abstract isAccessTokenBlacklisted(jti: string): Promise<boolean>;
}
