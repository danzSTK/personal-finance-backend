import { BcryptHashService } from '@/common/bcrypt-hash.service';
import { AppExceptionFilter } from '@/common/filters';
import { Email } from '@/common/domain/value-objects/email.value-object';
import { AuthProviderType, UserStatus } from '@/common/models/enums';
import { IHashService } from '@/common/models/interfaces';
import { createValidationException } from '@/common/validation';
import appConfig from '@/config/app.config';
import jwtConfig from '@/config/jwt.config';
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
import { CredentialsAuthProvider } from '@/modules/users/domain/entities/credentials-auth-provider.entity';
import { User } from '@/modules/users/domain/entities/user.entity';
import { IUserRepository } from '@/modules/users/domain/repositories/user.respository.interface';
import { HashedPassword } from '@/modules/users/domain/value-objects/hashed-password.value-object';
import { FindUserByEmailUseCase } from '@/modules/users/application/use-cases/find-by-user-email/find-user-by-email.use-case';
import { OperationalAlertService } from '@/shared/observability';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

describe('Sign-in HTTP contract (e2e)', () => {
  const existingEmail = 'existing@example.com';
  const missingEmail = 'missing@example.com';
  const validPassword = 'SenhaQa123';
  let app: INestApplication;
  let notify: jest.Mock;
  let signInUseCase: { execute: jest.Mock };
  let userRepository: { findByEmail: jest.Mock };
  let user: User;

  const withoutTimestamp = (body: unknown) => ({ ...(body as Record<string, unknown>), timestamp: undefined });

  const buildUser = (passwordHash: string) => {
    const userId = randomUUID();
    const now = new Date();

    return User.reconstitute(
      {
        userName: null,
        firstName: null,
        lastName: null,
        email: Email.reconstitute(existingEmail),
        status: UserStatus.ACTIVE,
        avatarAssetId: null,
        authProviders: [
          CredentialsAuthProvider.create(
            {
              provider: AuthProviderType.EMAIL,
              providerUserId: existingEmail,
              passwordHash: HashedPassword.reconstitute(passwordHash),
              userId,
              createdAt: now,
              updatedAt: now,
            },
            randomUUID(),
          ),
        ],
        createdAt: now,
        updatedAt: now,
      },
      userId,
    );
  };

  beforeAll(() => {
    user = buildUser(bcrypt.hashSync(validPassword, 4));
  });

  beforeEach(async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    notify = jest.fn();
    signInUseCase = {
      execute: jest.fn().mockResolvedValue({ accessToken: 'access-token', refreshToken: 'refresh-token' }),
    };
    userRepository = {
      findByEmail: jest.fn((email: Email) => Promise.resolve(email.value === existingEmail ? user : null)),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [AuthController],
      providers: [
        LocalStrategy,
        ValidateCredentialsUseCase,
        FindUserByEmailUseCase,
        { provide: IUserRepository, useValue: userRepository },
        { provide: IHashService, useClass: BcryptHashService },
        { provide: SignInUseCase, useValue: signInUseCase },
        { provide: SignUpUseCase, useValue: {} },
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
        { provide: jwtConfig.KEY, useValue: { accessExpiresIn: '15m', refreshExpiresIn: '7d' } },
        { provide: appConfig.KEY, useValue: { frontendUrl: 'https://app.example.com' } },
      ],
    })
      .overrideGuard(PasswordChangeCostGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new AppExceptionFilter({ notify } as unknown as OperationalAlertService));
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
    jest.restoreAllMocks();
    await app.close();
  });

  const httpServer = (): Parameters<typeof request>[0] => app.getHttpServer() as Parameters<typeof request>[0];

  describe('POST /auth/sign-in', () => {
    it('authenticates valid credentials and sets both session cookies', async () => {
      const response = await request(httpServer())
        .post('/auth/sign-in')
        .send({ email: ` ${existingEmail.toUpperCase()} `, password: validPassword })
        .expect(200);

      const cookies = (response.headers['set-cookie'] as unknown as string[]).join(';');

      expect(cookies).toContain('accessToken=access-token');
      expect(cookies).toContain('refreshToken=refresh-token');
      expect(signInUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({ userId: user.id }));
      expect(notify).not.toHaveBeenCalled();
    });

    it.each([
      ['wrong password for an existing account', existingEmail, 'wrong-password'],
      ['unknown account', missingEmail, validPassword],
      ['password above the UTF-8 byte limit', existingEmail, 'é'.repeat(40)],
    ])('keeps the generic 401 for %s', async (_name, email, password) => {
      const response = await request(httpServer()).post('/auth/sign-in').send({ email, password }).expect(401);

      expect(response.body).toMatchObject({ message: 'Invalid credentials' });
      expect(signInUseCase.execute).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
    });

    it.each([
      ['email number', { email: 123, password: validPassword }],
      ['email array', { email: [existingEmail], password: validPassword }],
      ['email object', { email: { a: 1 }, password: validPassword }],
      ['email missing', { password: validPassword }],
      ['password object', { email: existingEmail, password: { a: 1 } }],
      ['password number', { email: existingEmail, password: 123 }],
      ['password missing', { email: existingEmail }],
    ])('rejects %s with 400 before any credential lookup', async (_name, body) => {
      const response = await request(httpServer()).post('/auth/sign-in').send(body).expect(400);

      expect(response.body).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(userRepository.findByEmail).not.toHaveBeenCalled();
      expect(signInUseCase.execute).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
    });

    it.each([
      ['password object', { password: { a: 1 } }],
      ['password number', { password: 123 }],
      ['password missing', {}],
    ])('returns the same 400 for %s whether or not the account exists', async (_name, partialBody) => {
      const existing = await request(httpServer())
        .post('/auth/sign-in')
        .send({ email: existingEmail, ...partialBody })
        .expect(400);
      const missing = await request(httpServer())
        .post('/auth/sign-in')
        .send({ email: missingEmail, ...partialBody })
        .expect(400);

      expect(withoutTimestamp(existing.body)).toEqual(withoutTimestamp(missing.body));
      expect(notify).not.toHaveBeenCalled();
    });

    it('rejects a request without a JSON body with 400', async () => {
      await request(httpServer()).post('/auth/sign-in').expect(400);

      expect(notify).not.toHaveBeenCalled();
    });
  });
});
