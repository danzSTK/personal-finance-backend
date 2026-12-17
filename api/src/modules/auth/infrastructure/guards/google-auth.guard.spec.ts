import { ExecutionContext, Logger } from '@nestjs/common';
import { AuthorizationError, InternalOAuthError, TokenError } from 'passport-oauth2';
import {
  GoogleLoginRedirectErrorCode,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import { GoogleAuthGuard } from '@/modules/auth/infrastructure/guards/google-auth.guard';
import { GoogleLoginAuthPayload } from '@/modules/auth/infrastructure/strategies/google.strategy';
import { GoogleOAuthStateFailureReasons } from '@/modules/auth/infrastructure/constants/google-oauth-state.constants';
import {
  GOOGLE_OAUTH_MISSING_AUTHORIZATION_RESPONSE,
  GOOGLE_OAUTH_PROVIDER_REJECTION,
} from '@/modules/auth/infrastructure/guards/google-oauth-callback-failure';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';

describe('GoogleAuthGuard', () => {
  const context = {} as ExecutionContext;
  const sensitiveMessage = 'Bad Request: code=4/0AX4XfWh-secret state=abc user@example.com';
  let guard: GoogleAuthGuard;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    guard = new GoogleAuthGuard();
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  describe('handleRequest', () => {
    it.each([
      ['TokenError', new TokenError(sensitiveMessage, 'invalid_grant')],
      ['AuthorizationError', new AuthorizationError(sensitiveMessage, 'access_denied')],
      ['InternalOAuthError', new InternalOAuthError(sensitiveMessage, { statusCode: 500 })],
    ])('converts %s into a failed payload and logs only flow and error name', (errorName, error) => {
      const result = guard.handleRequest(error, false, undefined, context);

      expect(result).toEqual({ success: false, errorCode: GoogleLoginRedirectErrorCode.GOOGLE_OAUTH_FAILED });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith({
        event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED,
        flow: GoogleOAuthFlows.LOGIN,
        errorName,
      });
      expect(JSON.stringify(warnSpy.mock.calls)).not.toContain('secret');
      expect(JSON.stringify(warnSpy.mock.calls)).not.toContain('user@example.com');
    });

    it('rethrows any other error unchanged', () => {
      const error = new Error('database down');

      expect(() => guard.handleRequest(error, false, undefined, context)).toThrow(error);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('converts a Passport rejection without error (e.g. consent denied) into a failed payload', () => {
      const result = guard.handleRequest(null, false, { message: sensitiveMessage }, context, 401);

      expect(result).toEqual({ success: false, errorCode: GoogleLoginRedirectErrorCode.GOOGLE_OAUTH_FAILED });
      expect(warnSpy).toHaveBeenCalledWith({
        event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED,
        flow: GoogleOAuthFlows.LOGIN,
        errorName: GOOGLE_OAUTH_PROVIDER_REJECTION,
      });
      expect(JSON.stringify(warnSpy.mock.calls)).not.toContain('secret');
    });

    it('returns the strategy payload on success', () => {
      const payload: GoogleLoginAuthPayload = {
        success: false,
        errorCode: GoogleLoginRedirectErrorCode.ACCOUNT_LINK_REQUIRED,
      };

      expect(guard.handleRequest(null, payload, undefined, context)).toBe(payload);
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe('state rejection', () => {
    it.each(Object.values(GoogleOAuthStateFailureReasons))(
      'sends %s to the generic login error redirect and logs only the reason',
      reason => {
        const result = guard.handleRequest(null, false, { reason }, context, 403);

        expect(result).toEqual({ success: false, errorCode: GoogleLoginRedirectErrorCode.GOOGLE_OAUTH_FAILED });
        expect(warnSpy).toHaveBeenCalledWith({
          event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED,
          flow: GoogleOAuthFlows.LOGIN,
          errorName: reason,
        });
      },
    );
  });

  describe('canActivate', () => {
    it('rejects a callback without code or error without starting a new Google authorization', () => {
      const request: { query: Record<string, string>; user?: unknown } = { query: {} };
      const executionContext = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
      const superCanActivateSpy = jest.spyOn(
        Object.getPrototypeOf(GoogleAuthGuard.prototype) as { canActivate: (ctx: ExecutionContext) => unknown },
        'canActivate',
      );

      expect(guard.canActivate(executionContext)).toBe(true);

      expect(superCanActivateSpy).not.toHaveBeenCalled();
      expect(request.user).toEqual({ success: false, errorCode: GoogleLoginRedirectErrorCode.GOOGLE_OAUTH_FAILED });
      expect(warnSpy).toHaveBeenCalledWith({
        event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED,
        flow: GoogleOAuthFlows.LOGIN,
        errorName: GOOGLE_OAUTH_MISSING_AUTHORIZATION_RESPONSE,
      });

      superCanActivateSpy.mockRestore();
    });
  });
});
