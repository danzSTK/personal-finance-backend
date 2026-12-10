import { Email } from '@/common/domain/value-objects/email.value-object';
import { AppExceptionFilter } from '@/common/filters';
import { UserStatus } from '@/common/models/enums';
import { AuthRequest } from '@/common/models/interfaces/auth-request.interface';
import { createValidationException } from '@/common/validation';
import appConfig from '@/config/app.config';
import googleOauthConfig from '@/config/google-oauth.config';
import jwtConfig from '@/config/jwt.config';
import { RedisService } from '@/database/redis/redis.service';
import { RefreshTokenValidationService } from '@/modules/auth/application/services/refresh-token-validation.service';
import { ChangeUserPasswordUseCase } from '@/modules/auth/application/use-cases/change-user-password/change-user-password.use-case';
import { ConfirmEmailVerificationUseCase } from '@/modules/auth/application/use-cases/confirm-email-verification/confirm-email-verification.use-case';
import { GetActiveSessionsUseCase } from '@/modules/auth/application/use-cases/get-active-sessions/get-active-sessions.use-case';
import { GetEmailVerificationResendStatusUseCase } from '@/modules/auth/application/use-cases/get-email-verification-resend-status/get-email-verification-resend-status.use-case';
import { GetPasswordChangeStatusUseCase } from '@/modules/auth/application/use-cases/get-password-change-status/get-password-change-status.use-case';
import { LinkEmailProviderUseCase } from '@/modules/auth/application/use-cases/link-email-provider/link-email-provider.use-case';
import { LogoutUseCase } from '@/modules/auth/application/use-cases/logout/logout.use-case';
import { RefreshTokensUseCase } from '@/modules/auth/application/use-cases/refresh-tokens/refresh-tokens.use-case';
import { ResendEmailVerificationUseCase } from '@/modules/auth/application/use-cases/resend-email-verification/resend-email-verification.use-case';
import { RevokeSessionUseCase } from '@/modules/auth/application/use-cases/revoke-session/revoke-session.use-case';
import { SignInUseCase } from '@/modules/auth/application/use-cases/sign-in/sign-in.use-case';
import { SignUpUseCase } from '@/modules/auth/application/use-cases/sign-up/sign-up.use-case';
import { LinkGoogleProviderUseCase } from '@/modules/auth/application/use-cases/link-google-provider/link-google-provider.use-case';
import { OAuthCallbackUseCase } from '@/modules/auth/application/use-cases/oauth-callback/oauth-callback.use-case';
import { GoogleAuthGuard } from '@/modules/auth/infrastructure/guards/google-auth.guard';
import { GoogleLinkInitAuthGuard } from '@/modules/auth/infrastructure/guards/google-link-init-auth.guard';
import { JwtRefreshGuard } from '@/modules/auth/infrastructure/guards/jwt-refresh.guard';
import { GoogleLinkStrategy } from '@/modules/auth/infrastructure/strategies/google-link.strategy';
import { GoogleLoginAuthPayload, GoogleStrategy } from '@/modules/auth/infrastructure/strategies/google.strategy';
import { PasswordChangeCostGuard } from '@/modules/auth/presentation/guards/password-change-cost.guard';
import { AuthController } from '@/modules/auth/presentation/http/auth.controller';
import { User } from '@/modules/users/domain/entities/user.entity';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';
import { EmailVerificationStatusGuard } from '@/shared/guards/email-verification-status.guard';
import { EmailVerificationResendStatus } from '@/modules/auth/domain/constants/email-verification.constants';
import { ExecutionContext, INestApplication, Logger, Provider, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

const FRONTEND_URL = 'https://app.example.com';
const EMAIL_VERIFICATION_REQUIRED = 'EMAIL_VERIFICATION_REQUIRED';

const authControllerProviders = (signInUseCase: { execute: jest.Mock }, sessionId: string): Provider[] => [
  { provide: APP_GUARD, useClass: EmailVerificationStatusGuard },
  { provide: SignUpUseCase, useValue: {} },
  { provide: SignInUseCase, useValue: signInUseCase },
  { provide: LogoutUseCase, useValue: { execute: jest.fn().mockResolvedValue(undefined) } },
  { provide: ConfirmEmailVerificationUseCase, useValue: {} },
  {
    provide: ResendEmailVerificationUseCase,
    useValue: { execute: jest.fn().mockResolvedValue({ status: EmailVerificationResendStatus.QUEUED }) },
  },
  {
    provide: GetEmailVerificationResendStatusUseCase,
    useValue: {
      execute: jest.fn().mockResolvedValue({
        status: EmailVerificationResendStatus.AVAILABLE,
        available: true,
        manualResendsUsed: 0,
        manualResendsRemaining: 5,
        lastLogicalSendAt: null,
      }),
    },
  },
  {
    provide: RefreshTokensUseCase,
    useValue: {
      execute: jest.fn().mockResolvedValue({ accessToken: 'new-access', refreshToken: 'new-refresh' }),
    },
  },
  { provide: GetActiveSessionsUseCase, useValue: { execute: jest.fn().mockResolvedValue([]) } },
  { provide: RevokeSessionUseCase, useValue: { execute: jest.fn().mockResolvedValue(undefined) } },
  { provide: LinkEmailProviderUseCase, useValue: { execute: jest.fn().mockResolvedValue(undefined) } },
  { provide: RefreshTokenValidationService, useValue: { getSessionJti: jest.fn().mockReturnValue(sessionId) } },
  { provide: ChangeUserPasswordUseCase, useValue: { execute: jest.fn().mockResolvedValue(undefined) } },
  {
    provide: GetPasswordChangeStatusUseCase,
    useValue: { execute: jest.fn().mockResolvedValue({ status: true }) },
  },
  { provide: jwtConfig.KEY, useValue: { accessExpiresIn: '15m', refreshExpiresIn: '7d' } },
  { provide: appConfig.KEY, useValue: { frontendUrl: FRONTEND_URL } },
];

describe('Google login redirects and pending-email access control (e2e)', () => {
  let app: INestApplication;
  let signInUseCase: { execute: jest.Mock };
  let googlePayload: GoogleLoginAuthPayload;
  let authenticatedUser: User | null;

  const sessionId = randomUUID();
  const buildUser = (status: UserStatus): User =>
    User.reconstitute(
      {
        userName: null,
        firstName: 'Daniel',
        lastName: null,
        email: Email.reconstitute('daniel@example.com'),
        status,
        avatarAssetId: null,
        authProviders: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      randomUUID(),
    );

  const http = () => request(app.getHttpServer() as Parameters<typeof request>[0]);

  beforeEach(async () => {
    signInUseCase = {
      execute: jest.fn().mockResolvedValue({ accessToken: 'access-jwt', refreshToken: 'refresh-jwt' }),
    };
    authenticatedUser = null;
    googlePayload = { success: false, errorCode: 'account_link_required' };

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: authControllerProviders(signInUseCase, sessionId),
    })
      .overrideGuard(PasswordChangeCostGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(GoogleLinkInitAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(GoogleAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest<{ user?: unknown }>().user = googlePayload;

          return true;
        },
      })
      .overrideGuard(JwtRefreshGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest<{ user?: unknown }>().user = {
            id: authenticatedUser?.id,
            oldRefreshTokenJti: sessionId,
            familyId: null,
          };

          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const authRequest = req as AuthRequest;

      if (authenticatedUser) {
        authRequest.user = authenticatedUser;
        authRequest.authToken = { sub: authenticatedUser.id, jti: sessionId, credentialVersion: 1 };
      }

      next();
    });
    app.useGlobalFilters(new AppExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: createValidationException,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET /auth/google/callback', () => {
    it.each(['account_link_required', 'google_email_not_verified'] as const)(
      'redirects a failed login (%s) to the frontend error URL without cookies or session',
      async errorCode => {
        googlePayload = { success: false, errorCode };

        const response = await http().get('/auth/google/callback').expect(302);

        expect(response.headers.location).toBe(`${FRONTEND_URL}/auth/callback?error=${errorCode}`);
        expect(response.headers['set-cookie']).toBeUndefined();
        expect(signInUseCase.execute).not.toHaveBeenCalled();
      },
    );

    it('opens a session and redirects to the callback URL with both authentication cookies on success', async () => {
      const user = buildUser(UserStatus.PENDING_PROFILE);
      googlePayload = { success: true, user };

      const response = await http().get('/auth/google/callback').expect(302);
      const cookies = response.headers['set-cookie'] as unknown as string[];

      expect(response.headers.location).toBe(`${FRONTEND_URL}/auth/callback`);
      expect(cookies).toHaveLength(2);
      expect(cookies.some(cookie => cookie.startsWith('accessToken=access-jwt') && cookie.includes('HttpOnly'))).toBe(
        true,
      );
      expect(cookies.some(cookie => cookie.startsWith('refreshToken=refresh-jwt') && cookie.includes('HttpOnly'))).toBe(
        true,
      );
      expect(signInUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: user.id,
          email: 'daniel@example.com',
          status: UserStatus.PENDING_PROFILE,
          credentialVersion: user.credentialVersion,
        }),
      );
    });
  });

  describe('EmailVerificationStatusGuard over AuthController', () => {
    const accountSensitiveRoutes = [
      { method: 'get', path: '/auth/providers/link/google', body: undefined },
      { method: 'post', path: '/auth/providers/link/email', body: { password: 'password123' } },
      {
        method: 'post',
        path: '/auth/password/change',
        body: { currentPassword: 'current-password', newPassword: 'new-password' },
      },
      { method: 'get', path: '/auth/password/change/status', body: undefined },
    ] as const;

    const pendingAllowedRoutes = [
      { method: 'get', path: '/auth/sessions', status: 200 },
      { method: 'delete', path: `/auth/sessions/${randomUUID()}`, status: 204 },
      { method: 'post', path: '/auth/logout', status: 200 },
      { method: 'post', path: '/auth/email-verification/resend', status: 202 },
      { method: 'get', path: '/auth/email-verification/resend/status', status: 200 },
      { method: 'post', path: '/auth/refresh', status: 201 },
    ] as const;

    const call = (route: { method: 'get' | 'post' | 'delete'; path: string; body?: object }) =>
      http()
        [route.method](route.path)
        .set('Cookie', ['accessToken=access-jwt', 'refreshToken=refresh-jwt'])
        .send(route.body);

    it.each(accountSensitiveRoutes)(
      'blocks a PENDING_EMAIL_VERIFICATION user on $method $path with EMAIL_VERIFICATION_REQUIRED',
      async route => {
        authenticatedUser = buildUser(UserStatus.PENDING_EMAIL_VERIFICATION);

        const response = await call(route).expect(403);

        expect(response.body).toMatchObject({ code: EMAIL_VERIFICATION_REQUIRED });
      },
    );

    it.each(pendingAllowedRoutes)(
      'lets a PENDING_EMAIL_VERIFICATION user reach $method $path',
      async ({ method, path, status }) => {
        authenticatedUser = buildUser(UserStatus.PENDING_EMAIL_VERIFICATION);

        await call({ method, path }).expect(status);
      },
    );

    it.each(accountSensitiveRoutes)('lets an ACTIVE user reach $method $path', async route => {
      authenticatedUser = buildUser(UserStatus.ACTIVE);

      const response = await call(route);

      expect(response.status).toBeLessThan(300);
      expect(response.body).not.toMatchObject({ code: EMAIL_VERIFICATION_REQUIRED });
    });
  });
});

describe('Google OAuth callback failures with the real guards and strategies (e2e)', () => {
  let app: INestApplication;
  let loginStrategy: GoogleStrategy;
  let linkStrategy: GoogleLinkStrategy;
  let signInUseCase: { execute: jest.Mock };
  let errorLogSpy: jest.SpyInstance;
  let warnLogSpy: jest.SpyInstance;

  const http = () => request(app.getHttpServer() as Parameters<typeof request>[0]);

  /** Simula a resposta do endpoint de token do Google sem acessar a rede. */
  const stubTokenExchange = (strategy: GoogleStrategy | GoogleLinkStrategy, tokenError: unknown): void => {
    (strategy as unknown as { _oauth2: { getOAuthAccessToken: jest.Mock } })._oauth2.getOAuthAccessToken = jest.fn(
      (_code: string, _params: unknown, callback: (error: unknown) => void) => callback(tokenError),
    );
  };

  const invalidGrant = { statusCode: 400, data: JSON.stringify({ error: 'invalid_grant' }) };
  const googleUnavailable = { statusCode: 503, data: 'Service Unavailable' };

  beforeEach(async () => {
    signInUseCase = { execute: jest.fn() };
    errorLogSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    warnLogSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        ...authControllerProviders(signInUseCase, randomUUID()),
        GoogleStrategy,
        GoogleLinkStrategy,
        {
          provide: googleOauthConfig.KEY,
          useValue: {
            clientID: 'google-client-id',
            clientSecret: 'google-client-secret',
            callbackURL: 'https://api.example.com/auth/google/callback',
            linkCallbackUri: 'https://api.example.com/auth/providers/link/google/callback',
          },
        },
        { provide: OAuthCallbackUseCase, useValue: { execute: jest.fn() } },
        { provide: LinkGoogleProviderUseCase, useValue: { execute: jest.fn() } },
        { provide: RedisService, useValue: { get: jest.fn(), set: jest.fn(), del: jest.fn() } },
      ],
    })
      .overrideGuard(PasswordChangeCostGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(GoogleLinkInitAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    loginStrategy = moduleRef.get(GoogleStrategy);
    linkStrategy = moduleRef.get(GoogleLinkStrategy);

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    errorLogSpy.mockRestore();
    warnLogSpy.mockRestore();
  });

  const expectNoUnhandledException = (): void => {
    expect(errorLogSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: ObservabilityLogEvents.UNHANDLED_HTTP_EXCEPTION }),
    );
  };

  it('keeps redirecting GET /auth/google to the Google consent screen', async () => {
    const response = await http().get('/auth/google').expect(302);
    const location = new URL(response.headers.location);

    expect(location.origin + location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(location.searchParams.get('client_id')).toBe('google-client-id');
  });

  describe('GET /auth/google/callback', () => {
    it.each([
      ['an invalid, expired or reused code (TokenError)', invalidGrant],
      ['a failure calling Google (InternalOAuthError)', googleUnavailable],
    ])('redirects to the frontend error URL on %s', async (_label, tokenError) => {
      stubTokenExchange(loginStrategy, tokenError);

      const response = await http().get('/auth/google/callback?code=invalido').expect(302);

      expect(response.headers.location).toBe(`${FRONTEND_URL}/auth/callback?error=google_oauth_failed`);
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(signInUseCase.execute).not.toHaveBeenCalled();
      expectNoUnhandledException();
      expect(warnLogSpy).toHaveBeenCalledWith(
        expect.objectContaining({ event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED, flow: 'login' }),
      );
      expect(JSON.stringify(warnLogSpy.mock.calls)).not.toContain('invalido');
    });

    it('redirects to the frontend error URL when Google returns an error such as invalid_request (AuthorizationError)', async () => {
      const response = await http()
        .get('/auth/google/callback?error=invalid_request&error_description=secret-detail')
        .expect(302);

      expect(response.headers.location).toBe(`${FRONTEND_URL}/auth/callback?error=google_oauth_failed`);
      expect(response.headers['set-cookie']).toBeUndefined();
      expectNoUnhandledException();
      expect(JSON.stringify(warnLogSpy.mock.calls)).not.toContain('secret-detail');
    });

    it('redirects to the frontend error URL when the user denies consent (access_denied)', async () => {
      const response = await http().get('/auth/google/callback?error=access_denied').expect(302);

      expect(response.headers.location).toBe(`${FRONTEND_URL}/auth/callback?error=google_oauth_failed`);
      expect(response.headers['set-cookie']).toBeUndefined();
      expectNoUnhandledException();
    });
  });

  describe('GET /auth/providers/link/google/callback', () => {
    it.each([
      ['an invalid, expired or reused code (TokenError)', invalidGrant],
      ['a failure calling Google (InternalOAuthError)', googleUnavailable],
    ])('redirects to the frontend link error URL on %s', async (_label, tokenError) => {
      stubTokenExchange(linkStrategy, tokenError);

      const response = await http().get('/auth/providers/link/google/callback?code=invalido&state=abc').expect(302);

      expect(response.headers.location).toBe(`${FRONTEND_URL}/auth/link?error=google_oauth_failed`);
      expect(response.headers['set-cookie']).toBeUndefined();
      expectNoUnhandledException();
      expect(warnLogSpy).toHaveBeenCalledWith(
        expect.objectContaining({ event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED, flow: 'link' }),
      );
      expect(JSON.stringify(warnLogSpy.mock.calls)).not.toContain('abc');
    });

    it.each(['access_denied', 'invalid_request'])(
      'redirects to the frontend link error URL when Google reports error=%s',
      async googleError => {
        const response = await http()
          .get(`/auth/providers/link/google/callback?error=${googleError}&state=abc`)
          .expect(302);

        expect(response.headers.location).toBe(`${FRONTEND_URL}/auth/link?error=google_oauth_failed`);
        expect(response.headers['set-cookie']).toBeUndefined();
        expectNoUnhandledException();
      },
    );
  });
});
