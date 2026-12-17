import { Email } from '@/common/domain/value-objects/email.value-object';
import { AppExceptionFilter } from '@/common/filters';
import { UserStatus } from '@/common/models/enums';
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
import { PasswordChangeCostGuard } from '@/modules/auth/presentation/guards/password-change-cost.guard';
import { AuthController } from '@/modules/auth/presentation/http/auth.controller';
import { User } from '@/modules/users/domain/entities/user.entity';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

describe('Sign-up firstName HTTP contract (e2e)', () => {
  let app: INestApplication;
  let signUpUseCase: { execute: jest.Mock };

  const buildSignUpResult = (firstName: string | null) => {
    const now = new Date();

    return {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      user: User.reconstitute(
        {
          userName: null,
          firstName,
          lastName: null,
          email: Email.reconstitute('novo@example.com'),
          status: UserStatus.PENDING_EMAIL_VERIFICATION,
          avatarAssetId: null,
          authProviders: [],
          createdAt: now,
          updatedAt: now,
        },
        randomUUID(),
      ),
    };
  };

  const payload = (firstName: unknown) => ({
    userName: 'novo_usuario',
    email: 'novo@example.com',
    password: 'SenhaQa123',
    firstName,
  });

  beforeEach(async () => {
    signUpUseCase = { execute: jest.fn().mockResolvedValue(buildSignUpResult('José')) };

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: SignUpUseCase, useValue: signUpUseCase },
        { provide: SignInUseCase, useValue: {} },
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

  const httpServer = (): Parameters<typeof request>[0] => app.getHttpServer() as Parameters<typeof request>[0];

  describe('POST /auth/sign-up', () => {
    it.each([
      ['URL em texto livre', 'Sua conta foi suspensa http://golpe.com'],
      ['marcação HTML', '<b>Joao</b>'],
      ['quebra de linha', 'Joao\nSilva'],
      ['dígitos', 'Joao123'],
    ])('rejeita firstName com %s com 400 VALIDATION_ERROR sem chamar o caso de uso', async (_label, firstName) => {
      const response = await request(httpServer()).post('/auth/sign-up').send(payload(firstName)).expect(400);

      expect(response.body).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });
      expect(signUpUseCase.execute).not.toHaveBeenCalled();
    });

    it('aceita nome com acento e repassa o firstName aparado ao caso de uso', async () => {
      await request(httpServer()).post('/auth/sign-up').send(payload('  José  ')).expect(201);

      expect(signUpUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'José' }));
    });

    it('mantém firstName opcional', async () => {
      signUpUseCase.execute.mockResolvedValue(buildSignUpResult(null));

      await request(httpServer()).post('/auth/sign-up').send(payload(undefined)).expect(201);

      expect(signUpUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({ firstName: undefined }));
    });
  });
});
