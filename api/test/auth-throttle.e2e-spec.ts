import { BcryptHashService } from '@/common/bcrypt-hash.service';
import { AppExceptionFilter } from '@/common/filters';
import { AUTH_CONSTANTS } from '@/common/models/constants/auth.constants';
import { IHashService } from '@/common/models/interfaces';
import { createValidationException } from '@/common/validation';
import appConfig from '@/config/app.config';
import jwtConfig from '@/config/jwt.config';
import throttleConfig from '@/config/throttle.config';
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
import { ValidateCredentialsUseCase } from '@/modules/auth/application/use-cases/validate-credentials/validate-credentials.use-case';
import { LocalStrategy } from '@/modules/auth/infrastructure/strategies/local.strategy';
import { PasswordChangeCostGuard } from '@/modules/auth/presentation/guards/password-change-cost.guard';
import { AuthController } from '@/modules/auth/presentation/http/auth.controller';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { AuthThrottlerGuard } from '@/shared/guards/auth-throttler.guard';
import { OperationalAlertService } from '@/shared/observability';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PassportModule } from '@nestjs/passport';
import { ThrottlerModule } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import request from 'supertest';

const THROTTLE_ENV_KEYS = [
  'THROTTLE_AUTH_SIGNIN_TTL',
  'THROTTLE_AUTH_SIGNIN_LIMIT',
  'THROTTLE_AUTH_SIGNIN_BLOCKED_TTL',
  'THROTTLE_AUTH_SIGNUP_TTL',
  'THROTTLE_AUTH_SIGNUP_LIMIT',
  'THROTTLE_AUTH_SIGNUP_BLOCKED_TTL',
] as const;

describe('Auth throttle configuration (e2e)', () => {
  const originalEnv = Object.fromEntries(THROTTLE_ENV_KEYS.map(key => [key, process.env[key]]));
  let app: INestApplication;

  const startApp = async () => {
    // Resolve a configuração a partir do ambiente atual, como o ConfigModule faz no boot.
    const throttleSettings = throttleConfig();

    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, ThrottlerModule.forRoot({ throttlers: [{ name: 'default', ttl: 60000, limit: 20 }] })],
      controllers: [AuthController],
      providers: [
        { provide: APP_GUARD, useClass: AuthThrottlerGuard },
        LocalStrategy,
        ValidateCredentialsUseCase,
        { provide: IUserRepository, useValue: { findCredentialsByEmail: jest.fn().mockResolvedValue(null) } },
        { provide: IHashService, useClass: BcryptHashService },
        { provide: SignInUseCase, useValue: { execute: jest.fn() } },
        { provide: SignUpUseCase, useValue: { execute: jest.fn() } },
        { provide: LogoutUseCase, useValue: {} },
        { provide: ConfirmEmailVerificationUseCase, useValue: {} },
        { provide: ResendEmailVerificationUseCase, useValue: {} },
        { provide: RefreshTokensUseCase, useValue: {} },
        { provide: GetActiveSessionsUseCase, useValue: {} },
        { provide: RevokeSessionUseCase, useValue: {} },
        { provide: LinkEmailProviderUseCase, useValue: {} },
        { provide: RefreshTokenValidationService, useValue: {} },
        { provide: ChangeUserPasswordUseCase, useValue: {} },
        { provide: GetPasswordChangeStatusUseCase, useValue: {} },
        { provide: GetEmailVerificationResendStatusUseCase, useValue: {} },
        { provide: throttleConfig.KEY, useValue: throttleSettings },
        { provide: jwtConfig.KEY, useValue: { accessExpiresIn: '15m', refreshExpiresIn: '7d' } },
        { provide: appConfig.KEY, useValue: { frontendUrl: 'https://app.example.com' } },
      ],
    })
      .overrideGuard(PasswordChangeCostGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new AppExceptionFilter({ notify: jest.fn() } as unknown as OperationalAlertService));
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: createValidationException,
      }),
    );
    await app.init();
  };

  const httpServer = (): Parameters<typeof request>[0] => app.getHttpServer() as Parameters<typeof request>[0];
  const invalidSignIn = () =>
    request(httpServer()).post('/auth/sign-in').send({ email: 'missing@example.com', password: 'SenhaQa123' });
  // Corpo vazio: o throttler roda antes do pipe, então a tentativa conta e responde 400 enquanto há cota.
  const invalidSignUp = () => request(httpServer()).post('/auth/sign-up').send({});

  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    THROTTLE_ENV_KEYS.forEach(key => delete process.env[key]);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  afterAll(() => {
    THROTTLE_ENV_KEYS.forEach(key => {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    });
  });

  describe('POST /auth/sign-in', () => {
    it('blocks the second invalid attempt when THROTTLE_AUTH_SIGNIN_LIMIT=1', async () => {
      process.env.THROTTLE_AUTH_SIGNIN_LIMIT = '1';
      await startApp();

      await invalidSignIn().expect(401);
      const blocked = await invalidSignIn().expect(429);

      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('keeps the default limit when no variable is set', async () => {
      await startApp();

      for (let attempt = 1; attempt <= AUTH_CONSTANTS.throttles.signin.limit; attempt += 1) {
        await invalidSignIn().expect(401);
      }
      await invalidSignIn().expect(429);
    });
  });

  describe('POST /auth/sign-up', () => {
    it('blocks the third attempt when THROTTLE_AUTH_SIGNUP_LIMIT=2', async () => {
      process.env.THROTTLE_AUTH_SIGNUP_LIMIT = '2';
      await startApp();

      await invalidSignUp().expect(400);
      await invalidSignUp().expect(400);
      await invalidSignUp().expect(429);
    });

    it('keeps the default limit when no variable is set', async () => {
      await startApp();

      for (let attempt = 1; attempt <= AUTH_CONSTANTS.throttles.signup.limit; attempt += 1) {
        await invalidSignUp().expect(400);
      }
      await invalidSignUp().expect(429);
    });
  });

  it('does not share the counter between sign-in and sign-up profiles', async () => {
    process.env.THROTTLE_AUTH_SIGNIN_LIMIT = '1';
    await startApp();

    await invalidSignIn().expect(401);
    await invalidSignIn().expect(429);
    await invalidSignUp().expect(400);
  });
});
