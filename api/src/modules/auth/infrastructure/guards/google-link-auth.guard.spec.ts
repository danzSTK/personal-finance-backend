import { ExecutionContext, Logger } from '@nestjs/common';
import { AuthorizationError, InternalOAuthError, TokenError } from 'passport-oauth2';
import {
  GoogleLinkRedirectErrorCode,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import { GoogleLinkAuthPayload } from '@/modules/auth/infrastructure/strategies/google-link.strategy';
import { GoogleLinkAuthGuard } from '@/modules/auth/infrastructure/guards/google-link-auth.guard';
import { GoogleOAuthStateFailureReasons } from '@/modules/auth/infrastructure/constants/google-oauth-state.constants';
import { GOOGLE_OAUTH_PROVIDER_REJECTION } from '@/modules/auth/infrastructure/guards/google-oauth-callback-failure';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';

describe('GoogleLinkAuthGuard', () => {
  const context = {} as ExecutionContext;
  const sensitiveMessage = 'Bad Request: code=4/0AX4XfWh-secret state=abc user@example.com';
  let guard: GoogleLinkAuthGuard;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    guard = new GoogleLinkAuthGuard();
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

      expect(result).toEqual({ success: false, errorCode: GoogleLinkRedirectErrorCode.GOOGLE_OAUTH_FAILED });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith({
        event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED,
        flow: GoogleOAuthFlows.LINK,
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

      expect(result).toEqual({ success: false, errorCode: GoogleLinkRedirectErrorCode.GOOGLE_OAUTH_FAILED });
      expect(warnSpy).toHaveBeenCalledWith({
        event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED,
        flow: GoogleOAuthFlows.LINK,
        errorName: GOOGLE_OAUTH_PROVIDER_REJECTION,
      });
      expect(JSON.stringify(warnSpy.mock.calls)).not.toContain('secret');
    });

    it('returns the strategy payload on success', () => {
      const payload: GoogleLinkAuthPayload = { success: true };

      expect(guard.handleRequest(null, payload, undefined, context)).toBe(payload);
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe('state rejection', () => {
    it.each([
      [GoogleOAuthStateFailureReasons.MISSING_STATE, GoogleLinkRedirectErrorCode.MISSING_STATE],
      [GoogleOAuthStateFailureReasons.INVALID_STATE, GoogleLinkRedirectErrorCode.INVALID_STATE],
      [GoogleOAuthStateFailureReasons.BROWSER_MISMATCH, GoogleLinkRedirectErrorCode.INVALID_STATE],
      [GoogleOAuthStateFailureReasons.SESSION_MISMATCH, GoogleLinkRedirectErrorCode.INVALID_STATE],
    ])('maps %s to the %s link redirect and logs only the reason', (reason, errorCode) => {
      const result = guard.handleRequest(null, false, { reason }, context, 403);

      expect(result).toEqual({ success: false, errorCode });
      expect(warnSpy).toHaveBeenCalledWith({
        event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED,
        flow: GoogleOAuthFlows.LINK,
        errorName: reason,
      });
    });
  });

  describe('canActivate', () => {
    it('rejects a callback without code or error without starting a new Google authorization', async () => {
      const request: { query: Record<string, string>; user?: unknown } = { query: {} };
      const executionContext = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;

      await expect(guard.canActivate(executionContext)).resolves.toBe(true);

      expect(request.user).toEqual({ success: false, errorCode: GoogleLinkRedirectErrorCode.GOOGLE_OAUTH_FAILED });
    });
  });
});
