/* eslint-disable @typescript-eslint/unbound-method */
import { IsPublic } from '@/common/decorators/is-public.decorator';
import { Email } from '@/common/domain/value-objects/email.value-object';
import { AppExceptionFilter } from '@/common/filters';
import { UserStatus } from '@/common/models/enums';
import jwtConfig from '@/config/jwt.config';
import { JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { ISessionRepository } from '@/modules/auth/domain/repositories/session.repository.interface';
import { JwtRefreshGuard } from '@/modules/auth/infrastructure/guards/jwt-refresh.guard';
import { JwtRefreshStrategy } from '@/modules/auth/infrastructure/strategies/jwt-refresh.strategy';
import { JwtStrategy } from '@/modules/auth/infrastructure/strategies/jwt.strategy';
import { FindUserByIdUseCase } from '@/modules/users/application/use-cases/find-user-by-id/find-user-by-id.use-case';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { JwtAuthRejectionReason } from '@/shared/auth/jwt-auth-rejection';
import { JwtAuthGuard } from '@/shared/guards/jwt-auth.guard';
import { type IMetricsRecorder, METRICS_RECORDER } from '@/shared/observability';
import {
  ObservabilityLogEvents,
  ObservabilityMetricNames,
} from '@/shared/observability/constants/observability.constants';
import { Controller, Get, HttpCode, HttpStatus, INestApplication, Logger, Post, UseGuards } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

@Controller()
class JwtEdgeTestController {
  @Get('protected')
  getProtected() {
    return { ok: true };
  }

  @Get('public')
  @IsPublic()
  getPublic() {
    return { public: true };
  }

  @Post('auth/refresh')
  @HttpCode(HttpStatus.OK)
  @IsPublic()
  @UseGuards(JwtRefreshGuard)
  refresh() {
    return { message: 'Tokens refreshed successfully' };
  }
}

describe('JWT edge hardening, cookie invalidation and observability (e2e)', () => {
  const jwtConfiguration = {
    accessSecret: 'e2e-access-secret-with-at-least-43-characters-0001',
    refreshSecret: 'e2e-refresh-secret-with-at-least-43-characters-0002',
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
    issuer: 'https://api.e2e.example.com',
  };

  const userId = randomUUID();
  const activeUser = User.reconstitute(
    {
      userName: null,
      firstName: 'Test',
      lastName: 'User',
      email: Email.reconstitute('tester@example.com'),
      status: UserStatus.ACTIVE,
      avatarAssetId: null,
      authProviders: [],
      credentialVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    userId,
  );

  let app: INestApplication;
  let jwtService: JwtService;
  let findUserByIdUseCase: jest.Mocked<FindUserByIdUseCase>;
  let userRepository: jest.Mocked<IUserRepository>;
  let sessionRepository: jest.Mocked<ISessionRepository>;
  let metricsRecorder: jest.Mocked<IMetricsRecorder>;
  let warnSpy: jest.SpyInstance;

  const signAccessToken = (
    overrides: Record<string, unknown> = {},
    options: {
      secret?: string;
      algorithm?: 'HS256' | 'HS512';
      issuer?: string;
      expiresIn?: JwtSignOptions['expiresIn'];
    } = {},
  ): string =>
    jwtService.sign(
      {
        typ: JwtTokenType.ACCESS,
        jti: randomUUID(),
        sub: userId,
        email: 'tester@example.com',
        status: UserStatus.ACTIVE,
        credentialVersion: 1,
        ...overrides,
      },
      {
        secret: options.secret ?? jwtConfiguration.accessSecret,
        algorithm: options.algorithm ?? 'HS256',
        issuer: options.issuer ?? jwtConfiguration.issuer,
        expiresIn: options.expiresIn ?? '15m',
      },
    );

  const signRefreshToken = (
    overrides: Record<string, unknown> = {},
    options: {
      secret?: string;
      algorithm?: 'HS256' | 'HS512';
      issuer?: string;
      expiresIn?: JwtSignOptions['expiresIn'];
    } = {},
  ): string =>
    jwtService.sign(
      {
        typ: JwtTokenType.REFRESH,
        jti: randomUUID(),
        fid: randomUUID(),
        sub: userId,
        email: 'tester@example.com',
        status: UserStatus.ACTIVE,
        credentialVersion: 1,
        ...overrides,
      },
      {
        secret: options.secret ?? jwtConfiguration.refreshSecret,
        algorithm: options.algorithm ?? 'HS256',
        issuer: options.issuer ?? jwtConfiguration.issuer,
        expiresIn: options.expiresIn ?? '7d',
      },
    );

  const expectClearedBothAuthCookies = (setCookieHeader: unknown): void => {
    expect(Array.isArray(setCookieHeader)).toBe(true);
    const cookies = setCookieHeader as string[];
    expect(cookies).toHaveLength(2);

    const accessClear = cookies.find(cookie => cookie.startsWith('accessToken=;'));
    const refreshClear = cookies.find(cookie => cookie.startsWith('refreshToken=;'));

    expect(accessClear).toBeDefined();
    expect(accessClear).toContain('Path=/');
    expect(accessClear).toContain('HttpOnly');
    expect(accessClear).toContain('SameSite=Lax');
    expect(accessClear).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');

    expect(refreshClear).toBeDefined();
    expect(refreshClear).toContain('Path=/auth');
    expect(refreshClear).toContain('HttpOnly');
    expect(refreshClear).toContain('SameSite=Lax');
    expect(refreshClear).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  };

  beforeEach(async () => {
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    findUserByIdUseCase = {
      execute: jest.fn().mockResolvedValue(activeUser),
    } as unknown as jest.Mocked<FindUserByIdUseCase>;
    userRepository = {
      findCredentialVersionById: jest.fn().mockResolvedValue(1),
    } as unknown as jest.Mocked<IUserRepository>;
    sessionRepository = {
      isAccessTokenBlacklisted: jest.fn().mockResolvedValue(false),
    } as unknown as jest.Mocked<ISessionRepository>;
    metricsRecorder = {
      incrementCounter: jest.fn(),
      observeDuration: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({
          secret: jwtConfiguration.accessSecret,
          signOptions: {
            issuer: jwtConfiguration.issuer,
            algorithm: 'HS256',
          },
          verifyOptions: {
            issuer: jwtConfiguration.issuer,
            algorithms: ['HS256'],
          },
        }),
      ],
      controllers: [JwtEdgeTestController],
      providers: [
        JwtStrategy,
        JwtRefreshStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: FindUserByIdUseCase, useValue: findUserByIdUseCase },
        { provide: IUserRepository, useValue: userRepository },
        { provide: ISessionRepository, useValue: sessionRepository },
        { provide: METRICS_RECORDER, useValue: metricsRecorder },
        { provide: jwtConfig.KEY, useValue: jwtConfiguration },
      ],
    }).compile();

    jwtService = moduleRef.get(JwtService);
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  it('clears both cookies, records metric and emits Zero-PII warn log on malformed access token', async () => {
    const rawMalformed = 'definitely-not-a-valid-jwt-token';

    const response = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', [`accessToken=${rawMalformed}`, 'refreshToken=existing-refresh'])
      .expect(401);

    expect(response.body).toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED' });
    expectClearedBothAuthCookies(response.headers['set-cookie']);
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.MALFORMED_TOKEN,
      tokenKind: 'access',
    });
    expect(warnSpy).toHaveBeenCalledWith({
      event: ObservabilityLogEvents.AUTH_JWT_REJECTED,
      reason: JwtAuthRejectionReason.MALFORMED_TOKEN,
      tokenKind: 'access',
    });
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(rawMalformed);
  });

  it('clears both cookies and classifies wrong secret, wrong algorithm and wrong issuer as INVALID_SIGNATURE', async () => {
    const wrongSecretToken = signAccessToken({}, { secret: 'wrong-secret-at-least-43-characters-long-0000' });
    const wrongAlgToken = signAccessToken({}, { algorithm: 'HS512' });
    const wrongIssuerToken = signAccessToken({}, { issuer: 'https://evil.example.com' });

    for (const token of [wrongSecretToken, wrongAlgToken, wrongIssuerToken]) {
      const response = await request(app.getHttpServer() as Parameters<typeof request>[0])
        .get('/protected')
        .set('Cookie', [`accessToken=${token}`])
        .expect(401);

      expectClearedBothAuthCookies(response.headers['set-cookie']);
    }

    expect(metricsRecorder.incrementCounter).toHaveBeenCalledTimes(3);
    expect(metricsRecorder.incrementCounter).toHaveBeenNthCalledWith(
      1,
      ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL,
      { reason: JwtAuthRejectionReason.INVALID_SIGNATURE, tokenKind: 'access' },
    );
    expect(metricsRecorder.incrementCounter).toHaveBeenNthCalledWith(
      2,
      ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL,
      { reason: JwtAuthRejectionReason.INVALID_SIGNATURE, tokenKind: 'access' },
    );
    expect(metricsRecorder.incrementCounter).toHaveBeenNthCalledWith(
      3,
      ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL,
      { reason: JwtAuthRejectionReason.INVALID_SIGNATURE, tokenKind: 'access' },
    );
  });

  it('clears both cookies and classifies refresh typ sent as accessToken as INVALID_TOKEN_TYPE', async () => {
    const swappedToken = signAccessToken({ typ: JwtTokenType.REFRESH });

    const response = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', [`accessToken=${swappedToken}`])
      .expect(401);

    expectClearedBothAuthCookies(response.headers['set-cookie']);
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.INVALID_TOKEN_TYPE,
      tokenKind: 'access',
    });
    expect(warnSpy).toHaveBeenCalledWith({
      event: ObservabilityLogEvents.AUTH_JWT_REJECTED,
      reason: JwtAuthRejectionReason.INVALID_TOKEN_TYPE,
      tokenKind: 'access',
    });
  });

  it('clears both cookies and classifies validly signed token without jti as MISSING_REQUIRED_CLAIM', async () => {
    const missingJtiToken = signAccessToken({ jti: undefined });

    const response = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', [`accessToken=${missingJtiToken}`])
      .expect(401);

    expectClearedBothAuthCookies(response.headers['set-cookie']);
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM,
      tokenKind: 'access',
    });
    expect(warnSpy).toHaveBeenCalledWith({
      event: ObservabilityLogEvents.AUTH_JWT_REJECTED,
      reason: JwtAuthRejectionReason.MISSING_REQUIRED_CLAIM,
      tokenKind: 'access',
    });
  });

  it('clears both cookies on TOKEN_REVOKED and CREDENTIAL_VERSION_MISMATCH without anomalous warn log', async () => {
    const validToken = signAccessToken();

    sessionRepository.isAccessTokenBlacklisted.mockResolvedValueOnce(true);
    const revokedResponse = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', [`accessToken=${validToken}`])
      .expect(401);

    expectClearedBothAuthCookies(revokedResponse.headers['set-cookie']);
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.TOKEN_REVOKED,
      tokenKind: 'access',
    });

    userRepository.findCredentialVersionById.mockResolvedValueOnce(2);
    const versionMismatchResponse = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', [`accessToken=${validToken}`])
      .expect(401);

    expectClearedBothAuthCookies(versionMismatchResponse.headers['set-cookie']);
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.CREDENTIAL_VERSION_MISMATCH,
      tokenKind: 'access',
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('preserves refreshToken cookie on expired access token so POST /auth/refresh keeps working', async () => {
    const expiredAccessToken = signAccessToken({}, { expiresIn: -10 });
    const validRefreshToken = signRefreshToken();

    const expiredResponse = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', [`accessToken=${expiredAccessToken}`, `refreshToken=${validRefreshToken}`])
      .expect(401);

    expect(expiredResponse.headers['set-cookie']).toBeUndefined();
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.TOKEN_EXPIRED,
      tokenKind: 'access',
    });
    expect(warnSpy).not.toHaveBeenCalled();

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .post('/auth/refresh')
      .set('Cookie', [`refreshToken=${validRefreshToken}`])
      .expect(200);
  });

  it('rejects access typ presented in refreshToken cookie on POST /auth/refresh', async () => {
    const accessAsRefresh = signRefreshToken({ typ: JwtTokenType.ACCESS });

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .post('/auth/refresh')
      .set('Cookie', [`refreshToken=${accessAsRefresh}`])
      .expect(401);
  });

  it('does not clear cookies on missing or whitespace accessToken cookie', async () => {
    const response = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', ['accessToken=   ', 'refreshToken=keep-me'])
      .expect(401);

    expect(response.headers['set-cookie']).toBeUndefined();
    expect(metricsRecorder.incrementCounter).toHaveBeenCalledWith(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason: JwtAuthRejectionReason.MISSING_TOKEN,
      tokenKind: 'access',
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('does not emit Set-Cookie on public routes or valid authenticated requests (including legacy token without typ)', async () => {
    const publicResponse = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/public')
      .expect(200);

    expect(publicResponse.headers['set-cookie']).toBeUndefined();

    const validToken = signAccessToken();
    const authResponse = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', [`accessToken=${validToken}`])
      .expect(200);

    expect(authResponse.headers['set-cookie']).toBeUndefined();

    const legacyToken = signAccessToken({ typ: undefined });
    const legacyResponse = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', [`accessToken=${legacyToken}`])
      .expect(200);

    expect(legacyResponse.headers['set-cookie']).toBeUndefined();
    expect(metricsRecorder.incrementCounter).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('preserves 503 DATABASE_UNAVAILABLE without clearing cookies when DB fails during JwtStrategy.validate', async () => {
    const validToken = signAccessToken();
    userRepository.findCredentialVersionById.mockRejectedValueOnce(
      Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' }),
    );

    const response = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/protected')
      .set('Cookie', [`accessToken=${validToken}`, 'refreshToken=keep-me'])
      .expect(503);

    expect(response.body).toMatchObject({ statusCode: 503, code: 'DATABASE_UNAVAILABLE' });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(metricsRecorder.incrementCounter).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
