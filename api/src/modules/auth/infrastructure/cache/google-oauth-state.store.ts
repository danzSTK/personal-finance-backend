import { AUTH_CONSTANTS } from '@/common/models/constants';
import { CacheKeys } from '@/common/utils/cache-keys.factory';
import { RedisService } from '@/database/redis/redis.service';
import {
  GoogleOAuthFlow,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import {
  GOOGLE_OAUTH_RANDOM_BYTES,
  GOOGLE_OAUTH_STATE_PATTERN,
  GoogleOAuthStateFailureReason,
  GoogleOAuthStateFailureReasons,
} from '@/modules/auth/infrastructure/constants/google-oauth-state.constants';
import { GoogleOAuthRequest } from '@/modules/auth/infrastructure/strategies/google-oauth-request.interface';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

interface GoogleOAuthStateRecord {
  codeVerifier: string;
  /** SHA-256 (hex) do nonce entregue ao navegador em cookie `HttpOnly`. */
  nonceHash: string;
  /** Somente no vínculo: usuário autenticado que iniciou o fluxo. */
  userId?: string;
}

type StoreCallback = (error: Error | null, state?: string) => void;
type VerifyCallback = (
  error: Error | null,
  codeVerifier?: string | false,
  info?: { reason: GoogleOAuthStateFailureReason },
) => void;

type VerifyOutcome = { codeVerifier: string } | { reason: GoogleOAuthStateFailureReason };

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();
const randomToken = (): string => randomBytes(GOOGLE_OAUTH_RANDOM_BYTES).toString('base64url');

/**
 * State store do `passport-oauth2` (PKCE) para os fluxos OAuth do Google, sem `express-session`.
 *
 * - `store`: gera `state` e nonce aleatórios, grava `{ codeVerifier, hash(nonce), userId? }` no
 *   Redis (TTL curto) e entrega o nonce ao navegador em cookie `HttpOnly` restrito ao callback.
 * - `verify`: consome o registro (uso único, atômico), exige que o cookie do navegador
 *   corresponda ao nonce e, no vínculo, que a sessão do callback seja a do `state`.
 *
 * `store` e `verify` precisam manter aridade 5 e 3: o `passport-oauth2` escolhe a assinatura por
 * `Function.length`.
 */
export class GoogleOAuthStateStore {
  constructor(
    private readonly redisService: RedisService,
    private readonly flow: GoogleOAuthFlow,
  ) {}

  store(req: GoogleOAuthRequest, verifier: string, _state: unknown, _meta: unknown, callback: StoreCallback): void {
    this.persist(req, verifier).then(
      state => callback(null, state),
      (error: unknown) => callback(error instanceof Error ? error : new Error('Google OAuth state store failed')),
    );
  }

  verify(req: GoogleOAuthRequest, state: unknown, callback: VerifyCallback): void {
    this.consume(req, state).then(
      outcome =>
        'reason' in outcome ? callback(null, false, { reason: outcome.reason }) : callback(null, outcome.codeVerifier),
      (error: unknown) => callback(error instanceof Error ? error : new Error('Google OAuth state store failed')),
    );
  }

  private async persist(req: GoogleOAuthRequest, codeVerifier: string): Promise<string> {
    const userId = this.flow === GoogleOAuthFlows.LINK ? (req.user as { id?: string } | undefined)?.id : undefined;

    if (this.flow === GoogleOAuthFlows.LINK && !userId) {
      throw new Error('Google link flow requires an authenticated user');
    }

    if (!req.res) {
      throw new Error('Google OAuth state store requires the HTTP response');
    }

    const state = randomToken();
    const nonce = randomToken();
    const record: GoogleOAuthStateRecord = {
      codeVerifier,
      nonceHash: sha256(nonce).toString('hex'),
      ...(userId ? { userId } : {}),
    };

    await this.redisService.set(
      CacheKeys.auth.googleOAuthState(this.flow, state),
      record,
      AUTH_CONSTANTS.cookies.googleOAuthState.ttlMs,
    );

    req.res.cookie(this.cookie.key, nonce, {
      ...this.cookieOptions,
      maxAge: AUTH_CONSTANTS.cookies.googleOAuthState.ttlMs,
    });

    return state;
  }

  private async consume(req: GoogleOAuthRequest, rawState: unknown): Promise<VerifyOutcome> {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const nonce = cookies?.[this.cookie.key];

    if (nonce !== undefined) {
      req.res?.clearCookie(this.cookie.key, this.cookieOptions);
    }

    if (rawState === undefined || rawState === '') {
      return { reason: GoogleOAuthStateFailureReasons.MISSING_STATE };
    }

    if (typeof rawState !== 'string' || !GOOGLE_OAUTH_STATE_PATTERN.test(rawState)) {
      return { reason: GoogleOAuthStateFailureReasons.INVALID_STATE };
    }

    const stored = await this.redisService.getAndDelete(CacheKeys.auth.googleOAuthState(this.flow, rawState));
    const record = stored ? this.parseRecord(stored) : null;

    if (!record) {
      return { reason: GoogleOAuthStateFailureReasons.INVALID_STATE };
    }

    if (typeof nonce !== 'string' || !timingSafeEqual(sha256(nonce), Buffer.from(record.nonceHash, 'hex'))) {
      return { reason: GoogleOAuthStateFailureReasons.BROWSER_MISMATCH };
    }

    if (this.flow === GoogleOAuthFlows.LINK) {
      if (!record.userId || req.googleLinkSessionUserId !== record.userId) {
        return { reason: GoogleOAuthStateFailureReasons.SESSION_MISMATCH };
      }

      req.googleLinkStateUserId = record.userId;
    }

    return { codeVerifier: record.codeVerifier };
  }

  private parseRecord(stored: string): GoogleOAuthStateRecord | null {
    try {
      const parsed = JSON.parse(stored) as Partial<GoogleOAuthStateRecord>;

      if (
        typeof parsed.codeVerifier !== 'string' ||
        typeof parsed.nonceHash !== 'string' ||
        !SHA256_HEX_PATTERN.test(parsed.nonceHash)
      ) {
        return null;
      }

      return parsed as GoogleOAuthStateRecord;
    } catch {
      return null;
    }
  }

  private get cookie() {
    return this.flow === GoogleOAuthFlows.LINK
      ? AUTH_CONSTANTS.cookies.googleOAuthState.link
      : AUTH_CONSTANTS.cookies.googleOAuthState.login;
  }

  private get cookieOptions() {
    return {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: this.cookie.path,
    } as const;
  }
}
