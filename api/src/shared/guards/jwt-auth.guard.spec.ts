/* eslint-disable @typescript-eslint/unbound-method */
import { AUTH_CONSTANTS } from '@/common/models/constants';
import { JwtAuthRejectionException, JwtAuthRejectionReason } from '@/shared/auth/jwt-auth-rejection';
import { JwtAuthGuard } from '@/shared/guards/jwt-auth.guard';
import { type IMetricsRecorder } from '@/shared/observability';
import {
  ObservabilityLogEvents,
  ObservabilityMetricNames,
} from '@/shared/observability/constants/observability.constants';
import { ExecutionContext, Logger, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

describe('JwtAuthGuard', () => {
  let reflector: Reflector;
  let metricsRecorder: jest.Mocked<IMetricsRecorder>;
  let guard: JwtAuthGuard;
  let warnSpy: jest.SpyInstance;

  const createHttpContext = (cookies: Record<string, unknown> = {}) => {
    const request = {
      cookies,
      ip: '203.0.113.42',
      originalUrl: '/transactions?token=secret-query',
      headers: {
        'user-agent': 'Sensitive-UA/1.0',
        cookie: 'accessToken=raw-secret-jwt; refreshToken=raw-refresh-jwt',
      },
    };
    const response = {
      clearCookie: jest.fn(),
    };
    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;

    return { context, request, response };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    reflector = new Reflector();
    metricsRecorder = {
      incrementCounter: jest.fn(),
      observeDuration: jest.fn(),
    };
    guard = new JwtAuthGuard(reflector, metricsRecorder);
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the authenticated user without clearing cookies or recording rejection telemetry', () => {
    const user = { id: 'user-1' };
    const { context, response } = createHttpContext({ accessToken: 'valid-jwt' });

    expect(guard.handleRequest(null, user, undefined, context)).toBe(user);
    expect(response.clearCookie).not.toHaveBeenCalled();
    expect(metricsRecorder.incrementCounter).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('propagates non-UnauthorizedException infrastructure errors without clearing cookies or masking as 401', () => {
    const dbError = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' });
    const { context, response } = createHttpContext({ accessToken: 'valid-jwt' });

    expect(() => guard.handleRequest(dbError, null, undefined, context)).toThrow(dbError);
    expect(response.clearCookie).not.toHaveBeenCalled();
    expect(metricsRecorder.incrementCounter).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('preserves refreshToken cookie and avoids security logs on normal TOKEN_EXPIRED', () => {
    const { context, response } = createHttpContext({ accessToken: 'expired-jwt' });
    const info = Object.assign(new Error('jwt expired'), { name: 'TokenExpiredError' });

    expect(() => guard.handleRequest(null, null, info, context)).toThrow(UnauthorizedException);
    expect(response.clearCookie).not.toHaveBeenCalled();
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.TOKEN_EXPIRED,
      tokenKind: 'access',
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('preserves refreshToken cookie and avoids security logs on MISSING_TOKEN (including whitespace cookie)', () => {
    const { context, response } = createHttpContext({ accessToken: '   ' });

    expect(() => guard.handleRequest(null, null, new Error('No auth token'), context)).toThrow(UnauthorizedException);
    expect(response.clearCookie).not.toHaveBeenCalled();
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.MISSING_TOKEN,
      tokenKind: 'access',
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('clears both cookies with coherent attributes and emits Zero-PII metric and warn log for MALFORMED_TOKEN', () => {
    const { context, response } = createHttpContext({ accessToken: 'not-a-jwt-secret-value' });
    const info = Object.assign(new Error('jwt malformed: raw-sensitive-fragment'), { name: 'JsonWebTokenError' });

    expect(() => guard.handleRequest(null, null, info, context)).toThrow(UnauthorizedException);

    expect(response.clearCookie).toHaveBeenCalledTimes(2);
    expect(response.clearCookie).toHaveBeenCalledWith(AUTH_CONSTANTS.cookies.accessTokenKey, {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.accessTokenPath,
    });
    expect(response.clearCookie).toHaveBeenCalledWith(AUTH_CONSTANTS.cookies.refreshTokenKey, {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.refreshTokenPath,
    });

    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.MALFORMED_TOKEN,
      tokenKind: 'access',
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const [firstWarnCall] = warnSpy.mock.calls as Array<[Record<string, unknown>]>;
    const loggedPayload = firstWarnCall[0];
    expect(loggedPayload).toEqual({
      event: ObservabilityLogEvents.AUTH_JWT_REJECTED,
      reason: JwtAuthRejectionReason.MALFORMED_TOKEN,
      tokenKind: 'access',
    });

    const serialized = JSON.stringify(loggedPayload);
    expect(serialized).not.toContain('not-a-jwt-secret-value');
    expect(serialized).not.toContain('raw-sensitive-fragment');
    expect(serialized).not.toContain('203.0.113.42');
    expect(serialized).not.toContain('Sensitive-UA');
    expect(serialized).not.toContain('/transactions');
  });

  it('clears both cookies without anomalous warn log on TOKEN_REVOKED', () => {
    const { context, response } = createHttpContext({ accessToken: 'revoked-jwt' });
    const err = new JwtAuthRejectionException(JwtAuthRejectionReason.TOKEN_REVOKED);

    expect(() => guard.handleRequest(err, null, undefined, context)).toThrow(JwtAuthRejectionException);
    expect(response.clearCookie).toHaveBeenCalledTimes(2);
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.TOKEN_REVOKED,
      tokenKind: 'access',
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('rate-limits anomalous warn logs under flood while still recording every metric', () => {
    const info = Object.assign(new Error('invalid signature'), { name: 'JsonWebTokenError' });

    for (let index = 0; index < 15; index += 1) {
      const { context } = createHttpContext({ accessToken: `forged-jwt-${index}` });
      expect(() => guard.handleRequest(null, null, info, context)).toThrow(UnauthorizedException);
    }

    expect(metricsRecorder.incrementCounter).toHaveBeenCalledTimes(15);
    expect(warnSpy).toHaveBeenCalledTimes(10);
  });

  it('degrades gracefully when IMetricsRecorder is omitted in isolated test modules', () => {
    const standaloneGuard = new JwtAuthGuard(reflector);
    const { context, response } = createHttpContext({ accessToken: 'malformed' });
    const info = Object.assign(new Error('jwt malformed'), { name: 'JsonWebTokenError' });

    expect(() => standaloneGuard.handleRequest(null, null, info, context)).toThrow(UnauthorizedException);
    expect(response.clearCookie).toHaveBeenCalledTimes(2);
  });
});
