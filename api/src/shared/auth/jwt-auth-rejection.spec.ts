import {
  classifyJwtAuthFailure,
  hasNonEmptyAccessTokenCookie,
  isAnomalousJwtRejection,
  JwtAuthRejectionException,
  JwtAuthRejectionReason,
  JwtRejectionLogRateLimiter,
  shouldClearAuthCookies,
} from '@/shared/auth/jwt-auth-rejection';

describe('jwt-auth-rejection', () => {
  describe('hasNonEmptyAccessTokenCookie', () => {
    it('returns true only for non-empty non-whitespace string accessToken cookies', () => {
      expect(hasNonEmptyAccessTokenCookie({ cookies: { accessToken: 'abc.def.ghi' } })).toBe(true);
      expect(hasNonEmptyAccessTokenCookie({ cookies: { accessToken: '' } })).toBe(false);
      expect(hasNonEmptyAccessTokenCookie({ cookies: { accessToken: '   ' } })).toBe(false);
      expect(hasNonEmptyAccessTokenCookie({ cookies: { accessToken: 123 } })).toBe(false);
      expect(hasNonEmptyAccessTokenCookie({ cookies: {} })).toBe(false);
      expect(hasNonEmptyAccessTokenCookie(undefined)).toBe(false);
    });
  });

  describe('classifyJwtAuthFailure', () => {
    it.each([
      JwtAuthRejectionReason.INVALID_TOKEN_TYPE,
      JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM,
      JwtAuthRejectionReason.TOKEN_REVOKED,
      JwtAuthRejectionReason.CREDENTIAL_VERSION_MISMATCH,
      JwtAuthRejectionReason.USER_NOT_FOUND,
      JwtAuthRejectionReason.USER_BLOCKED,
    ])('returns typed reason %s from JwtAuthRejectionException regardless of message text', reason => {
      const error = new JwtAuthRejectionException(reason, 'arbitrary message');

      expect(classifyJwtAuthFailure(error, undefined, true)).toBe(reason);
    });

    it('returns MISSING_TOKEN when accessToken cookie is missing or blank', () => {
      expect(classifyJwtAuthFailure(null, new Error('No auth token'), false)).toBe(
        JwtAuthRejectionReason.MISSING_TOKEN,
      );
    });

    it('returns TOKEN_EXPIRED for TokenExpiredError info', () => {
      const info = Object.assign(new Error('jwt expired'), { name: 'TokenExpiredError' });

      expect(classifyJwtAuthFailure(null, info, true)).toBe(JwtAuthRejectionReason.TOKEN_EXPIRED);
    });

    it('returns TOKEN_NOT_ACTIVE for NotBeforeError info', () => {
      const info = Object.assign(new Error('jwt not active'), { name: 'NotBeforeError' });

      expect(classifyJwtAuthFailure(null, info, true)).toBe(JwtAuthRejectionReason.TOKEN_NOT_ACTIVE);
    });

    it.each([
      'jwt malformed',
      'invalid token',
      'Unexpected token x in JSON at position 0',
      'Unexpected end of JSON input',
      'jwt must be a string',
    ])('classifies JsonWebTokenError(%s) as MALFORMED_TOKEN', message => {
      const info = Object.assign(new Error(message), { name: 'JsonWebTokenError' });

      expect(classifyJwtAuthFailure(null, info, true)).toBe(JwtAuthRejectionReason.MALFORMED_TOKEN);
    });

    it.each([
      'invalid signature',
      'invalid algorithm',
      'jwt issuer invalid. expected: https://api.example.com',
      'jwt signature is required',
    ])('classifies JsonWebTokenError(%s) as INVALID_SIGNATURE', message => {
      const info = Object.assign(new Error(message), { name: 'JsonWebTokenError' });

      expect(classifyJwtAuthFailure(null, info, true)).toBe(JwtAuthRejectionReason.INVALID_SIGNATURE);
    });

    it('falls back to UNKNOWN for unrecognized errors or missing info', () => {
      expect(classifyJwtAuthFailure(null, undefined, true)).toBe(JwtAuthRejectionReason.UNKNOWN);
      expect(classifyJwtAuthFailure(null, new Error('unmapped error'), true)).toBe(JwtAuthRejectionReason.UNKNOWN);
    });
  });

  describe('shouldClearAuthCookies', () => {
    it.each([
      JwtAuthRejectionReason.MALFORMED_TOKEN,
      JwtAuthRejectionReason.INVALID_SIGNATURE,
      JwtAuthRejectionReason.INVALID_TOKEN_TYPE,
      JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM,
      JwtAuthRejectionReason.TOKEN_REVOKED,
      JwtAuthRejectionReason.CREDENTIAL_VERSION_MISMATCH,
      JwtAuthRejectionReason.USER_NOT_FOUND,
      JwtAuthRejectionReason.USER_BLOCKED,
    ])('returns true for definitive credential/session failure %s', reason => {
      expect(shouldClearAuthCookies(reason)).toBe(true);
    });

    it.each([
      JwtAuthRejectionReason.MISSING_TOKEN,
      JwtAuthRejectionReason.TOKEN_EXPIRED,
      JwtAuthRejectionReason.TOKEN_NOT_ACTIVE,
      JwtAuthRejectionReason.UNKNOWN,
    ])('returns false for non-definitive or normal lifecycle failure %s', reason => {
      expect(shouldClearAuthCookies(reason)).toBe(false);
    });
  });

  describe('isAnomalousJwtRejection', () => {
    it.each([
      JwtAuthRejectionReason.MALFORMED_TOKEN,
      JwtAuthRejectionReason.INVALID_SIGNATURE,
      JwtAuthRejectionReason.INVALID_TOKEN_TYPE,
      JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM,
    ])('returns true for anomalous structural/integrity failure %s', reason => {
      expect(isAnomalousJwtRejection(reason)).toBe(true);
    });

    it.each([
      JwtAuthRejectionReason.MISSING_TOKEN,
      JwtAuthRejectionReason.TOKEN_EXPIRED,
      JwtAuthRejectionReason.TOKEN_NOT_ACTIVE,
      JwtAuthRejectionReason.TOKEN_REVOKED,
      JwtAuthRejectionReason.CREDENTIAL_VERSION_MISMATCH,
      JwtAuthRejectionReason.USER_NOT_FOUND,
      JwtAuthRejectionReason.USER_BLOCKED,
      JwtAuthRejectionReason.UNKNOWN,
    ])('returns false for non-anomalous reason %s', reason => {
      expect(isAnomalousJwtRejection(reason)).toBe(false);
    });
  });

  describe('JwtRejectionLogRateLimiter', () => {
    it('allows up to maxPerWindow logs per reason, suppresses burst excess, and reports suppressedCount on next window', () => {
      let currentMs = 1_000_000;
      const limiter = new JwtRejectionLogRateLimiter(3, 60_000, () => currentMs);

      expect(limiter.consume(JwtAuthRejectionReason.MALFORMED_TOKEN)).toEqual({ allowed: true, suppressedCount: 0 });
      expect(limiter.consume(JwtAuthRejectionReason.MALFORMED_TOKEN)).toEqual({ allowed: true, suppressedCount: 0 });
      expect(limiter.consume(JwtAuthRejectionReason.MALFORMED_TOKEN)).toEqual({ allowed: true, suppressedCount: 0 });

      expect(limiter.consume(JwtAuthRejectionReason.MALFORMED_TOKEN)).toEqual({ allowed: false, suppressedCount: 0 });
      expect(limiter.consume(JwtAuthRejectionReason.MALFORMED_TOKEN)).toEqual({ allowed: false, suppressedCount: 0 });

      // Other category has an independent budget.
      expect(limiter.consume(JwtAuthRejectionReason.INVALID_SIGNATURE)).toEqual({ allowed: true, suppressedCount: 0 });

      currentMs += 60_000;

      expect(limiter.consume(JwtAuthRejectionReason.MALFORMED_TOKEN)).toEqual({ allowed: true, suppressedCount: 2 });
      expect(limiter.consume(JwtAuthRejectionReason.MALFORMED_TOKEN)).toEqual({ allowed: true, suppressedCount: 0 });
    });
  });
});
