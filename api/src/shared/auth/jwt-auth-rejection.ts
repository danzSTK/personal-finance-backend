import { AUTH_CONSTANTS } from '@/common/models/constants';
import { UnauthorizedException } from '@nestjs/common';

export const JwtAuthRejectionReason = {
  MISSING_TOKEN: 'missing_token',
  TOKEN_EXPIRED: 'token_expired',
  TOKEN_NOT_ACTIVE: 'token_not_active',
  MALFORMED_TOKEN: 'malformed_token',
  INVALID_SIGNATURE: 'invalid_signature',
  INVALID_TOKEN_TYPE: 'invalid_token_type',
  MISSING_REQUIRED_CLAIM: 'missing_required_claim',
  TOKEN_REVOKED: 'token_revoked',
  CREDENTIAL_VERSION_MISMATCH: 'credential_version_mismatch',
  USER_NOT_FOUND: 'user_not_found',
  USER_BLOCKED: 'user_blocked',
  UNKNOWN: 'unknown',
} as const;

export type JwtAuthRejectionReason = (typeof JwtAuthRejectionReason)[keyof typeof JwtAuthRejectionReason];

/**
 * Exceção interna da borda JWT que transporta o motivo tipado para o guard sem
 * alterar o contrato HTTP externo (`401 UNAUTHORIZED`) nem expor o motivo ao cliente.
 */
export class JwtAuthRejectionException extends UnauthorizedException {
  constructor(
    readonly reason: JwtAuthRejectionReason,
    message?: string,
  ) {
    super(message);
  }
}

const COOKIE_CLEARING_REASONS: ReadonlySet<JwtAuthRejectionReason> = new Set([
  JwtAuthRejectionReason.MALFORMED_TOKEN,
  JwtAuthRejectionReason.INVALID_SIGNATURE,
  JwtAuthRejectionReason.INVALID_TOKEN_TYPE,
  JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM,
  JwtAuthRejectionReason.TOKEN_REVOKED,
  JwtAuthRejectionReason.CREDENTIAL_VERSION_MISMATCH,
  JwtAuthRejectionReason.USER_NOT_FOUND,
  JwtAuthRejectionReason.USER_BLOCKED,
]);

const ANOMALOUS_REJECTION_REASONS: ReadonlySet<JwtAuthRejectionReason> = new Set([
  JwtAuthRejectionReason.MALFORMED_TOKEN,
  JwtAuthRejectionReason.INVALID_SIGNATURE,
  JwtAuthRejectionReason.INVALID_TOKEN_TYPE,
  JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM,
]);

export const shouldClearAuthCookies = (reason: JwtAuthRejectionReason): boolean => COOKIE_CLEARING_REASONS.has(reason);

export const isAnomalousJwtRejection = (reason: JwtAuthRejectionReason): boolean =>
  ANOMALOUS_REJECTION_REASONS.has(reason);

export const hasNonEmptyAccessTokenCookie = (request?: { cookies?: Record<string, unknown> }): boolean => {
  const token = request?.cookies?.[AUTH_CONSTANTS.cookies.accessTokenKey];

  return typeof token === 'string' && token.trim() !== '';
};

interface ErrorLike {
  name?: unknown;
  message?: unknown;
}

const readErrorMetadata = (value: unknown): { name: string; message: string } | null => {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const candidate = value as ErrorLike;

  return {
    name: typeof candidate.name === 'string' ? candidate.name : '',
    message: typeof candidate.message === 'string' ? candidate.message : '',
  };
};

const MALFORMED_JWT_MESSAGE_PATTERNS = [
  'jwt malformed',
  'invalid token',
  'unexpected token',
  'unexpected end',
  'jwt must be',
] as const;

const INVALID_SIGNATURE_JWT_MESSAGE_PATTERNS = [
  'invalid signature',
  'invalid algorithm',
  'jwt issuer invalid',
  'jwt signature is required',
] as const;

export const classifyJwtAuthFailure = (
  err: unknown,
  info: unknown,
  hasAccessTokenCookie: boolean,
): JwtAuthRejectionReason => {
  if (err instanceof JwtAuthRejectionException) {
    return err.reason;
  }

  if (!hasAccessTokenCookie) {
    return JwtAuthRejectionReason.MISSING_TOKEN;
  }

  const infoMeta = readErrorMetadata(info);

  if (!infoMeta) {
    return JwtAuthRejectionReason.UNKNOWN;
  }

  if (infoMeta.name === 'TokenExpiredError') {
    return JwtAuthRejectionReason.TOKEN_EXPIRED;
  }

  if (infoMeta.name === 'NotBeforeError') {
    return JwtAuthRejectionReason.TOKEN_NOT_ACTIVE;
  }

  if (infoMeta.name === 'JsonWebTokenError') {
    const normalizedMessage = infoMeta.message.toLowerCase();

    if (MALFORMED_JWT_MESSAGE_PATTERNS.some(pattern => normalizedMessage.includes(pattern))) {
      return JwtAuthRejectionReason.MALFORMED_TOKEN;
    }

    if (INVALID_SIGNATURE_JWT_MESSAGE_PATTERNS.some(pattern => normalizedMessage.includes(pattern))) {
      return JwtAuthRejectionReason.INVALID_SIGNATURE;
    }
  }

  return JwtAuthRejectionReason.UNKNOWN;
};

interface RateLimitBucket {
  windowStartMs: number;
  emitted: number;
  suppressed: number;
}

export interface JwtRejectionLogRateLimitDecision {
  allowed: boolean;
  suppressedCount: number;
}

export const DEFAULT_JWT_REJECTION_LOG_MAX_PER_WINDOW = 10;
export const DEFAULT_JWT_REJECTION_LOG_WINDOW_MS = 60_000;

/**
 * Limitador de taxa em memória por categoria (janela fixa, cardinalidade O(1))
 * para impedir amplificação de logs em floods de tokens malformados/forjados.
 */
export class JwtRejectionLogRateLimiter {
  private readonly buckets = new Map<JwtAuthRejectionReason, RateLimitBucket>();

  constructor(
    private readonly maxPerWindow: number = DEFAULT_JWT_REJECTION_LOG_MAX_PER_WINDOW,
    private readonly windowMs: number = DEFAULT_JWT_REJECTION_LOG_WINDOW_MS,
    private readonly now: () => number = () => Date.now(),
  ) {}

  consume(reason: JwtAuthRejectionReason): JwtRejectionLogRateLimitDecision {
    const currentTime = this.now();
    const existing = this.buckets.get(reason);

    if (!existing) {
      this.buckets.set(reason, { windowStartMs: currentTime, emitted: 1, suppressed: 0 });
      return { allowed: true, suppressedCount: 0 };
    }

    if (currentTime - existing.windowStartMs >= this.windowMs) {
      const previousSuppressed = existing.suppressed;
      this.buckets.set(reason, { windowStartMs: currentTime, emitted: 1, suppressed: 0 });
      return { allowed: true, suppressedCount: previousSuppressed };
    }

    if (existing.emitted < this.maxPerWindow) {
      existing.emitted += 1;
      return { allowed: true, suppressedCount: 0 };
    }

    existing.suppressed += 1;
    return { allowed: false, suppressedCount: 0 };
  }
}
