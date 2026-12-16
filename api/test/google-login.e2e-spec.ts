import { Email } from '@/common/domain/value-objects/email.value-object';
import { AppExceptionFilter } from '@/common/filters';
import { AUTH_CONSTANTS } from '@/common/models/constants';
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
import { JwtStrategy } from '@/modules/auth/infrastructure/strategies/jwt.strategy';
import { ISessionRepository } from '@/modules/auth/domain/repositories/session.repository.interface';
import { FindUserByIdUseCase } from '@/modules/users/application/use-cases/find-user-by-id/find-user-by-id.use-case';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { JwtAuthGuard } from '@/shared/guards/jwt-auth.guard';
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
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { NextFunction, Request, Response } from 'express';
import { createHash, randomUUID } from 'node:crypto';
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

describe('Google OAuth state, PKCE and callback failures with the real guards and strategies (e2e)', () => {
  const ACCESS_SECRET = 'e2e-access-secret';
  const ISSUER = 'https://api.example.com';
  const LOGIN_COOKIE = AUTH_CONSTANTS.cookies.googleOAuthState.login;
  const LINK_COOKIE = AUTH_CONSTANTS.cookies.googleOAuthState.link;
  const LOGIN_CALLBACK = '/auth/google/callback';
  const LINK_CALLBACK = '/auth/providers/link/google/callback';
  const LOGIN_ERROR_URL = `${FRONTEND_URL}/auth/callback?error=google_oauth_failed`;
  const linkErrorUrl = (code: string) => `${FRONTEND_URL}/auth/link?error=${code}`;

  let app: INestApplication;
  let loginStrategy: GoogleStrategy;
  let linkStrategy: GoogleLinkStrategy;
  let signInUseCase: { execute: jest.Mock };
  let oauthCallbackUseCase: { execute: jest.Mock };
  let linkGoogleProviderUseCase: { execute: jest.Mock };
  let tokenExchange: jest.Mock;
  let redisData: Map<string, string>;
  let errorLogSpy: jest.SpyInstance;
  let warnLogSpy: jest.SpyInstance;

  const userA = { id: randomUUID(), status: UserStatus.ACTIVE };
  const userB = { id: randomUUID(), status: UserStatus.ACTIVE };
  const usersById = new Map<string, { id: string; status: UserStatus }>([userA, userB].map(user => [user.id, user]));

  const http = () => request(app.getHttpServer() as Parameters<typeof request>[0]);
  const setCookies = (response: request.Response): string[] =>
    (response.headers['set-cookie'] ?? []) as unknown as string[];
  const sessionCookies = (response: request.Response): string[] =>
    setCookies(response).filter(
      cookie =>
        cookie.startsWith(`${AUTH_CONSTANTS.cookies.accessTokenKey}=`) ||
        cookie.startsWith(`${AUTH_CONSTANTS.cookies.refreshTokenKey}=`),
    );

  const accessTokenCookie = (user: { id: string }): string =>
    `${AUTH_CONSTANTS.cookies.accessTokenKey}=${new JwtService({ secret: ACCESS_SECRET }).sign(
      { sub: user.id, email: 'user@example.com', status: UserStatus.ACTIVE, jti: randomUUID(), credentialVersion: 1 },
      { issuer: ISSUER, expiresIn: '5m' },
    )}`;

  /** Simula token endpoint e perfil do Google sem rede; `tokenError` simula falha do token endpoint. */
  const stubGoogle = (strategy: GoogleStrategy | GoogleLinkStrategy, tokenError?: unknown): void => {
    const internals = strategy as unknown as {
      _oauth2: { getOAuthAccessToken: jest.Mock };
      userProfile: (accessToken: string, done: (error: unknown, profile?: unknown) => void) => void;
    };

    tokenExchange.mockImplementation(
      (_code: string, _params: unknown, callback: (error: unknown, accessToken?: string) => void) =>
        tokenError ? callback(tokenError) : callback(null, 'google-access-token'),
    );
    internals._oauth2.getOAuthAccessToken = tokenExchange;
    internals.userProfile = (_accessToken, done) =>
      done(null, {
        id: 'google-user-id',
        displayName: 'Maria',
        emails: [{ value: 'maria@example.com', verified: true }],
        provider: 'google',
      });
  };

  const invalidGrant = { statusCode: 400, data: JSON.stringify({ error: 'invalid_grant' }) };
  const googleUnavailable = { statusCode: 503, data: 'Service Unavailable' };

  /** Inicia um fluxo e devolve o `state`, o cookie de navegador (`nome=valor`) e a URL de autorização. */
  const startFlow = async (initPath: string, cookieKey: string, sessionCookie?: string) => {
    const test = http().get(initPath);
    const response = await (sessionCookie ? test.set('Cookie', sessionCookie) : test).expect(302);
    const location = new URL(response.headers.location);
    const stateCookie = setCookies(response).find(cookie => cookie.startsWith(`${cookieKey}=`));

    return {
      response,
      location,
      state: location.searchParams.get('state') ?? '',
      stateCookie: stateCookie?.split(';')[0] ?? '',
      rawStateCookie: stateCookie ?? '',
    };
  };

  const startLogin = () => startFlow('/auth/google', LOGIN_COOKIE.key);
  const startLink = (user: { id: string }) =>
    startFlow('/auth/providers/link/google', LINK_COOKIE.key, accessTokenCookie(user));

  const expectNoUnhandledException = (): void => {
    expect(errorLogSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: ObservabilityLogEvents.UNHANDLED_HTTP_EXCEPTION }),
    );
  };

  beforeEach(async () => {
    signInUseCase = {
      execute: jest.fn().mockResolvedValue({ accessToken: 'access-jwt', refreshToken: 'refresh-jwt' }),
    };
    oauthCallbackUseCase = {
      execute: jest.fn().mockResolvedValue(
        User.reconstitute(
          {
            userName: null,
            firstName: 'Maria',
            lastName: null,
            email: Email.reconstitute('maria@example.com'),
            status: UserStatus.ACTIVE,
            avatarAssetId: null,
            authProviders: [],
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          randomUUID(),
        ),
      ),
    };
    linkGoogleProviderUseCase = { execute: jest.fn().mockResolvedValue(undefined) };
    tokenExchange = jest.fn();
    redisData = new Map();
    errorLogSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    warnLogSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const redisFake = {
      set: jest.fn((key: string, value: unknown) => {
        redisData.set(key, JSON.stringify(value));
        return Promise.resolve();
      }),
      getAndDelete: jest.fn((key: string) => {
        const value = redisData.get(key) ?? null;
        redisData.delete(key);
        return Promise.resolve(value);
      }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        ...authControllerProviders(signInUseCase, randomUUID()),
        GoogleStrategy,
        GoogleLinkStrategy,
        JwtStrategy,
        {
          provide: googleOauthConfig.KEY,
          useValue: {
            clientID: 'google-client-id',
            clientSecret: 'google-client-secret',
            callbackURL: `https://api.example.com${LOGIN_CALLBACK}`,
            linkCallbackUri: `https://api.example.com${LINK_CALLBACK}`,
          },
        },
        {
          provide: jwtConfig.KEY,
          useValue: { accessSecret: ACCESS_SECRET, issuer: ISSUER, accessExpiresIn: '15m', refreshExpiresIn: '7d' },
        },
        { provide: OAuthCallbackUseCase, useValue: oauthCallbackUseCase },
        { provide: LinkGoogleProviderUseCase, useValue: linkGoogleProviderUseCase },
        { provide: RedisService, useValue: redisFake },
        {
          provide: FindUserByIdUseCase,
          useValue: { execute: jest.fn((id: string) => Promise.resolve(usersById.get(id) ?? null)) },
        },
        { provide: IUserRepository, useValue: { findCredentialVersionById: jest.fn().mockResolvedValue(1) } },
        { provide: ISessionRepository, useValue: { isAccessTokenBlacklisted: jest.fn().mockResolvedValue(false) } },
      ],
    })
      .overrideGuard(PasswordChangeCostGuard)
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

  describe('GET /auth/google', () => {
    it('redirects to Google with a random state and an S256 PKCE challenge, setting a restricted HttpOnly state cookie', async () => {
      const { location, state, rawStateCookie } = await startLogin();

      expect(location.origin + location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
      expect(location.searchParams.get('client_id')).toBe('google-client-id');
      expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(location.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(location.searchParams.get('code_challenge_method')).toBe('S256');
      expect(rawStateCookie).toContain('HttpOnly');
      expect(rawStateCookie).toContain('SameSite=Lax');
      expect(rawStateCookie).toContain(`Path=${LOGIN_CALLBACK}`);
      expect(rawStateCookie).toContain('Max-Age=600');
    });

    it('issues a different state per start', async () => {
      const first = await startLogin();
      const second = await startLogin();

      expect(second.state).not.toBe(first.state);
      expect(second.stateCookie).not.toBe(first.stateCookie);
    });
  });

  describe('GET /auth/google/callback', () => {
    it('opens a session for the browser that started the flow, sending the PKCE verifier to Google and clearing the state cookie', async () => {
      stubGoogle(loginStrategy);
      const { location, state, stateCookie } = await startLogin();

      const response = await http()
        .get(`${LOGIN_CALLBACK}?code=google-code&state=${state}`)
        .set('Cookie', stateCookie)
        .expect(302);

      expect(response.headers.location).toBe(`${FRONTEND_URL}/auth/callback`);
      expect(sessionCookies(response)).toHaveLength(2);
      expect(setCookies(response).some(cookie => cookie.startsWith(`${LOGIN_COOKIE.key}=;`))).toBe(true);
      expect(signInUseCase.execute).toHaveBeenCalledTimes(1);

      const [code, params] = tokenExchange.mock.calls[0] as [string, { code_verifier: string }];
      expect(code).toBe('google-code');
      expect(createHash('sha256').update(params.code_verifier).digest('base64url')).toBe(
        location.searchParams.get('code_challenge'),
      );
    });

    it('rejects a callback without the state cookie: error redirect, no Set-Cookie and no code exchange', async () => {
      stubGoogle(loginStrategy);
      const { state } = await startLogin();

      const response = await http().get(`${LOGIN_CALLBACK}?code=google-code&state=${state}`).expect(302);

      expect(response.headers.location).toBe(LOGIN_ERROR_URL);
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(tokenExchange).not.toHaveBeenCalled();
      expect(signInUseCase.execute).not.toHaveBeenCalled();
      expect(oauthCallbackUseCase.execute).not.toHaveBeenCalled();
      expectNoUnhandledException();
    });

    it('rejects a callback whose state cookie differs from the one issued, creating no session', async () => {
      stubGoogle(loginStrategy);
      const { state } = await startLogin();

      const response = await http()
        .get(`${LOGIN_CALLBACK}?code=google-code&state=${state}`)
        .set('Cookie', `${LOGIN_COOKIE.key}=${'A'.repeat(43)}`)
        .expect(302);

      expect(response.headers.location).toBe(LOGIN_ERROR_URL);
      expect(sessionCookies(response)).toHaveLength(0);
      expect(tokenExchange).not.toHaveBeenCalled();
      expect(signInUseCase.execute).not.toHaveBeenCalled();
    });

    it('rejects the state of one browser presented with the cookie of another browser', async () => {
      stubGoogle(loginStrategy);
      const victim = await startLogin();
      const attacker = await startLogin();

      const response = await http()
        .get(`${LOGIN_CALLBACK}?code=google-code&state=${attacker.state}`)
        .set('Cookie', victim.stateCookie)
        .expect(302);

      expect(response.headers.location).toBe(LOGIN_ERROR_URL);
      expect(sessionCookies(response)).toHaveLength(0);
      expect(signInUseCase.execute).not.toHaveBeenCalled();
    });

    it('rejects a reused state', async () => {
      stubGoogle(loginStrategy);
      const { state, stateCookie } = await startLogin();
      const callback = () => http().get(`${LOGIN_CALLBACK}?code=google-code&state=${state}`).set('Cookie', stateCookie);

      await callback().expect(302);
      const replay = await callback().expect(302);

      expect(replay.headers.location).toBe(LOGIN_ERROR_URL);
      expect(sessionCookies(replay)).toHaveLength(0);
      expect(signInUseCase.execute).toHaveBeenCalledTimes(1);
    });

    it('rejects an unknown state even with a state cookie present', async () => {
      stubGoogle(loginStrategy);
      const { stateCookie } = await startLogin();

      const response = await http()
        .get(`${LOGIN_CALLBACK}?code=google-code&state=${'B'.repeat(43)}`)
        .set('Cookie', stateCookie)
        .expect(302);

      expect(response.headers.location).toBe(LOGIN_ERROR_URL);
      expect(sessionCookies(response)).toHaveLength(0);
      expect(tokenExchange).not.toHaveBeenCalled();
    });

    it.each([
      ['an invalid, expired or reused code (TokenError)', invalidGrant],
      ['a failure calling Google (InternalOAuthError)', googleUnavailable],
    ])('redirects to the frontend error URL on %s', async (_label, tokenError) => {
      stubGoogle(loginStrategy, tokenError);
      const { state, stateCookie } = await startLogin();

      const response = await http()
        .get(`${LOGIN_CALLBACK}?code=invalido&state=${state}`)
        .set('Cookie', stateCookie)
        .expect(302);

      expect(response.headers.location).toBe(LOGIN_ERROR_URL);
      expect(sessionCookies(response)).toHaveLength(0);
      expect(signInUseCase.execute).not.toHaveBeenCalled();
      expectNoUnhandledException();
      expect(warnLogSpy).toHaveBeenCalledWith(
        expect.objectContaining({ event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED, flow: 'login' }),
      );
      expect(JSON.stringify(warnLogSpy.mock.calls)).not.toContain('invalido');
      expect(JSON.stringify(warnLogSpy.mock.calls)).not.toContain(state);
    });

    it('redirects to the frontend error URL when Google returns an error such as invalid_request (AuthorizationError)', async () => {
      const response = await http()
        .get(`${LOGIN_CALLBACK}?error=invalid_request&error_description=secret-detail`)
        .expect(302);

      expect(response.headers.location).toBe(LOGIN_ERROR_URL);
      expect(response.headers['set-cookie']).toBeUndefined();
      expectNoUnhandledException();
      expect(JSON.stringify(warnLogSpy.mock.calls)).not.toContain('secret-detail');
    });

    it('redirects to the frontend error URL when the user denies consent (access_denied)', async () => {
      const response = await http().get(`${LOGIN_CALLBACK}?error=access_denied`).expect(302);

      expect(response.headers.location).toBe(LOGIN_ERROR_URL);
      expect(response.headers['set-cookie']).toBeUndefined();
      expectNoUnhandledException();
    });

    it('does not start a new Google authorization from a callback without code or error', async () => {
      const response = await http().get(LOGIN_CALLBACK).expect(302);

      expect(response.headers.location).toBe(LOGIN_ERROR_URL);
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(redisData.size).toBe(0);
      expect(signInUseCase.execute).not.toHaveBeenCalled();
      expectNoUnhandledException();
    });
  });

  describe('GET /auth/providers/link/google', () => {
    it('requires an authenticated session', async () => {
      await http().get('/auth/providers/link/google').expect(401);

      expect(redisData.size).toBe(0);
    });

    it('redirects to Google with state and an S256 PKCE challenge, setting a restricted HttpOnly state cookie', async () => {
      const { location, state, rawStateCookie } = await startLink(userA);

      expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(location.searchParams.get('code_challenge_method')).toBe('S256');
      expect(location.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(rawStateCookie).toContain('HttpOnly');
      expect(rawStateCookie).toContain('SameSite=Lax');
      expect(rawStateCookie).toContain(`Path=${LINK_CALLBACK}`);
    });
  });

  describe('GET /auth/providers/link/google/callback', () => {
    const callback = (state: string, cookies: string[]) =>
      http().get(`${LINK_CALLBACK}?code=google-code&state=${state}`).set('Cookie', cookies);

    it('links Google to the user of the same browser session and sends the PKCE verifier', async () => {
      stubGoogle(linkStrategy);
      const { location, state, stateCookie } = await startLink(userA);

      const response = await callback(state, [stateCookie, accessTokenCookie(userA)]).expect(302);

      expect(response.headers.location).toBe(`${FRONTEND_URL}/auth/link?success=google`);
      expect(linkGoogleProviderUseCase.execute).toHaveBeenCalledWith({ userId: userA.id, googleId: 'google-user-id' });

      const [, params] = tokenExchange.mock.calls[0] as [string, { code_verifier: string }];
      expect(createHash('sha256').update(params.code_verifier).digest('base64url')).toBe(
        location.searchParams.get('code_challenge'),
      );
    });

    it('rejects the state of user A presented with the session of user B', async () => {
      stubGoogle(linkStrategy);
      const { state, stateCookie } = await startLink(userA);

      const response = await callback(state, [stateCookie, accessTokenCookie(userB)]).expect(302);

      expect(response.headers.location).toBe(linkErrorUrl('invalid_state'));
      expect(linkGoogleProviderUseCase.execute).not.toHaveBeenCalled();
      expect(tokenExchange).not.toHaveBeenCalled();
    });

    it('rejects the callback without a session', async () => {
      stubGoogle(linkStrategy);
      const { state, stateCookie } = await startLink(userA);

      const response = await callback(state, [stateCookie]).expect(302);

      expect(response.headers.location).toBe(linkErrorUrl('invalid_state'));
      expect(linkGoogleProviderUseCase.execute).not.toHaveBeenCalled();
      expect(tokenExchange).not.toHaveBeenCalled();
    });

    it('rejects the callback without the state cookie even with the right session', async () => {
      stubGoogle(linkStrategy);
      const { state } = await startLink(userA);

      const response = await callback(state, [accessTokenCookie(userA)]).expect(302);

      expect(response.headers.location).toBe(linkErrorUrl('invalid_state'));
      expect(linkGoogleProviderUseCase.execute).not.toHaveBeenCalled();
    });

    it('rejects a different state cookie and a reused state', async () => {
      stubGoogle(linkStrategy);
      const { state, stateCookie } = await startLink(userA);

      const wrongCookie = await callback(state, [`${LINK_COOKIE.key}=${'A'.repeat(43)}`, accessTokenCookie(userA)]);
      expect(wrongCookie.headers.location).toBe(linkErrorUrl('invalid_state'));

      const replay = await callback(state, [stateCookie, accessTokenCookie(userA)]);
      expect(replay.headers.location).toBe(linkErrorUrl('invalid_state'));
      expect(linkGoogleProviderUseCase.execute).not.toHaveBeenCalled();
    });

    it('keeps the missing_state error when the callback has no state', async () => {
      const response = await http()
        .get(`${LINK_CALLBACK}?code=google-code`)
        .set('Cookie', [accessTokenCookie(userA)])
        .expect(302);

      expect(response.headers.location).toBe(linkErrorUrl('missing_state'));
      expect(linkGoogleProviderUseCase.execute).not.toHaveBeenCalled();
    });

    it('does not start a new Google authorization from a callback without code or error', async () => {
      const response = await http().get(LINK_CALLBACK).expect(302);

      expect(response.headers.location).toBe(linkErrorUrl('google_oauth_failed'));
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(redisData.size).toBe(0);
      expectNoUnhandledException();
    });

    it.each([
      ['an invalid, expired or reused code (TokenError)', invalidGrant],
      ['a failure calling Google (InternalOAuthError)', googleUnavailable],
    ])('redirects to the frontend link error URL on %s', async (_label, tokenError) => {
      stubGoogle(linkStrategy, tokenError);
      const { state, stateCookie } = await startLink(userA);

      const response = await callback(state, [stateCookie, accessTokenCookie(userA)]).expect(302);

      expect(response.headers.location).toBe(linkErrorUrl('google_oauth_failed'));
      expect(linkGoogleProviderUseCase.execute).not.toHaveBeenCalled();
      expectNoUnhandledException();
      expect(warnLogSpy).toHaveBeenCalledWith(
        expect.objectContaining({ event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED, flow: 'link' }),
      );
      expect(JSON.stringify(warnLogSpy.mock.calls)).not.toContain(state);
    });

    it.each(['access_denied', 'invalid_request'])(
      'redirects to the frontend link error URL when Google reports error=%s',
      async googleError => {
        const response = await http().get(`${LINK_CALLBACK}?error=${googleError}&state=abc`).expect(302);

        expect(response.headers.location).toBe(linkErrorUrl('google_oauth_failed'));
        expect(response.headers['set-cookie']).toBeUndefined();
        expectNoUnhandledException();
      },
    );
  });
});
