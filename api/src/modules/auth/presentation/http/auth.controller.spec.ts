/* eslint-disable @typescript-eslint/unbound-method */
import { Email } from '@/common/domain/value-objects/email.value-object';
import { UserStatus } from '@/common/models/enums';
import { type SessionMetadata } from '@/common/models/interfaces';
import { AuthRequest } from '@/common/models/interfaces/auth-request.interface';
import appConfig from '@/config/app.config';
import jwtConfig from '@/config/jwt.config';
import { RefreshTokenValidationService } from '@/modules/auth/application/services/refresh-token-validation.service';
import { ChangeUserPasswordUseCase } from '@/modules/auth/application/use-cases/change-user-password/change-user-password.use-case';
import { GetPasswordChangeStatusUseCase } from '@/modules/auth/application/use-cases/get-password-change-status/get-password-change-status.use-case';
import { GetEmailVerificationResendStatusUseCase } from '@/modules/auth/application/use-cases/get-email-verification-resend-status/get-email-verification-resend-status.use-case';
import { ConfirmEmailVerificationUseCase } from '@/modules/auth/application/use-cases/confirm-email-verification/confirm-email-verification.use-case';
import { GetActiveSessionsUseCase } from '@/modules/auth/application/use-cases/get-active-sessions/get-active-sessions.use-case';
import { LinkEmailProviderUseCase } from '@/modules/auth/application/use-cases/link-email-provider/link-email-provider.use-case';
import { LogoutUseCase } from '@/modules/auth/application/use-cases/logout/logout.use-case';
import { RefreshTokensUseCase } from '@/modules/auth/application/use-cases/refresh-tokens/refresh-tokens.use-case';
import { ResendEmailVerificationUseCase } from '@/modules/auth/application/use-cases/resend-email-verification/resend-email-verification.use-case';
import { RevokeSessionUseCase } from '@/modules/auth/application/use-cases/revoke-session/revoke-session.use-case';
import { SignInUseCase } from '@/modules/auth/application/use-cases/sign-in/sign-in.use-case';
import { SignUpUseCase } from '@/modules/auth/application/use-cases/sign-up/sign-up.use-case';
import { AuthController } from '@/modules/auth/presentation/http/auth.controller';
import { PasswordChangeCostGuard } from '@/modules/auth/presentation/guards/password-change-cost.guard';
import {
  EmailVerificationResendRestriction,
  EmailVerificationResendStatus,
} from '@/modules/auth/domain/constants/email-verification.constants';
import { User } from '@/modules/users/domain/entities/user.entity';
import { GoogleLoginRedirectErrorCode } from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import { Test } from '@nestjs/testing';
import { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

describe('AuthController', () => {
  let controller: AuthController;
  let signInUseCase: jest.Mocked<SignInUseCase>;
  let changeUserPasswordUseCase: jest.Mocked<ChangeUserPasswordUseCase>;
  let getPasswordChangeStatusUseCase: jest.Mocked<GetPasswordChangeStatusUseCase>;
  let getEmailVerificationResendStatusUseCase: jest.Mocked<GetEmailVerificationResendStatusUseCase>;

  beforeEach(async () => {
    signInUseCase = {
      execute: jest.fn().mockResolvedValue({ accessToken: 'access-token', refreshToken: 'refresh-token' }),
    } as unknown as jest.Mocked<SignInUseCase>;
    changeUserPasswordUseCase = {
      execute: jest.fn().mockResolvedValue({ status: 'CHANGED' }),
    } as unknown as jest.Mocked<ChangeUserPasswordUseCase>;
    getPasswordChangeStatusUseCase = {
      execute: jest.fn().mockResolvedValue({ status: true }),
    } as unknown as jest.Mocked<GetPasswordChangeStatusUseCase>;
    getEmailVerificationResendStatusUseCase = {
      execute: jest.fn().mockResolvedValue({
        status: EmailVerificationResendStatus.AVAILABLE,
        available: true,
        manualResendsUsed: 0,
        manualResendsRemaining: 5,
        lastLogicalSendAt: null,
      }),
    } as unknown as jest.Mocked<GetEmailVerificationResendStatusUseCase>;
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: SignUpUseCase, useValue: {} },
        { provide: SignInUseCase, useValue: signInUseCase },
        { provide: LogoutUseCase, useValue: {} },
        { provide: ConfirmEmailVerificationUseCase, useValue: {} },
        { provide: ResendEmailVerificationUseCase, useValue: {} },
        { provide: RefreshTokensUseCase, useValue: {} },
        { provide: GetActiveSessionsUseCase, useValue: {} },
        { provide: RevokeSessionUseCase, useValue: {} },
        { provide: LinkEmailProviderUseCase, useValue: {} },
        { provide: RefreshTokenValidationService, useValue: {} },
        { provide: ChangeUserPasswordUseCase, useValue: changeUserPasswordUseCase },
        { provide: GetPasswordChangeStatusUseCase, useValue: getPasswordChangeStatusUseCase },
        { provide: GetEmailVerificationResendStatusUseCase, useValue: getEmailVerificationResendStatusUseCase },
        {
          provide: jwtConfig.KEY,
          useValue: {
            accessExpiresIn: '15m',
            refreshExpiresIn: '7d',
          },
        },
        {
          provide: appConfig.KEY,
          useValue: {
            frontendUrl: 'https://app.example.com',
          },
        },
      ],
    })
      .overrideGuard(PasswordChangeCostGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = moduleRef.get(AuthController);
  });

  describe('changePassword', () => {
    it('uses only authenticated identity/context and clears both auth cookies after success', async () => {
      const userId = randomUUID();
      const sessionId = randomUUID();
      const user = User.reconstitute(
        {
          userName: null,
          firstName: null,
          lastName: null,
          email: Email.reconstitute('user@example.com'),
          status: UserStatus.ACTIVE,
          avatarAssetId: null,
          authProviders: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        userId,
      );
      const request = {
        authToken: {
          jti: sessionId,
          sub: userId,
        },
        ip: '203.0.113.10',
        headers: {
          'user-agent': 'Test Browser',
        },
        socket: {
          remoteAddress: '203.0.113.10',
        },
      } as AuthRequest;
      const response = {
        clearCookie: jest.fn(),
      } as unknown as Response;

      await expect(
        controller.changePassword(
          user,
          {
            currentPassword: 'current-password',
            newPassword: 'new-password',
          },
          {
            browser: 'Test Browser',
            os: 'Test OS',
            device: 'Desktop',
            ip: '203.0.113.10',
            location: 'Fortaleza',
            loginAt: new Date().toISOString(),
          },
          request,
          response,
        ),
      ).resolves.toMatchObject({
        object: 'auth.password_change',
        status: 'CHANGED',
      });

      expect(changeUserPasswordUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          sessionId,
          ipAddress: '203.0.113.10',
          currentPassword: 'current-password',
          newPassword: 'new-password',
        }),
      );
      expect(response.clearCookie).toHaveBeenCalledTimes(2);
    });
  });

  describe('getPasswordChangeStatus', () => {
    it('uses the authenticated user and writes Retry-After only when unavailable', async () => {
      const userId = randomUUID();
      const user = User.reconstitute(
        {
          userName: null,
          firstName: null,
          lastName: null,
          email: Email.reconstitute('status@example.com'),
          status: UserStatus.ACTIVE,
          avatarAssetId: null,
          authProviders: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        userId,
      );
      const response = {
        setHeader: jest.fn(),
      } as unknown as Response;
      getPasswordChangeStatusUseCase.execute.mockResolvedValue({
        status: false,
        retryAfterSeconds: 91,
      });

      await expect(controller.getPasswordChangeStatus(user, response)).resolves.toMatchObject({
        object: 'auth.password_change_status',
        status: false,
      });

      expect(getPasswordChangeStatusUseCase.execute).toHaveBeenCalledWith({ userId });
      expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '91');
    });
  });

  describe('getEmailVerificationResendStatus', () => {
    it('serializes the blocked shape and synchronizes Retry-After without caching', async () => {
      const userId = randomUUID();
      const user = User.reconstitute(
        {
          userName: null,
          firstName: null,
          lastName: null,
          email: Email.reconstitute('pending@example.com'),
          status: UserStatus.PENDING_EMAIL_VERIFICATION,
          avatarAssetId: null,
          authProviders: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        userId,
      );
      const response = { setHeader: jest.fn() } as unknown as Response;
      getEmailVerificationResendStatusUseCase.execute.mockResolvedValue({
        status: EmailVerificationResendStatus.BLOCKED,
        available: false,
        blockedBy: EmailVerificationResendRestriction.COOLDOWN,
        retryAfterSeconds: 91,
        manualResendsUsed: 2,
        manualResendsRemaining: 3,
        lastLogicalSendAt: new Date('2026-08-26T00:00:00.000Z'),
      });

      await expect(controller.getEmailVerificationResendStatus(user, response)).resolves.toEqual({
        object: 'email_verification.resend_status.blocked',
        status: EmailVerificationResendStatus.BLOCKED,
        available: false,
        blockedBy: EmailVerificationResendRestriction.COOLDOWN,
        retryAfterSeconds: 91,
        manualResendsUsed: 2,
        manualResendsRemaining: 3,
        manualResendLimit: 5,
        windowSeconds: 86400,
        lastLogicalSendAt: '2026-08-26T00:00:00.000Z',
      });
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '91');
    });
  });

  describe('googleAuthCallback', () => {
    const sessionInfo = {
      location: 'Brazil',
      browser: 'Chrome',
      os: 'Linux',
      device: 'Desktop',
    } as SessionMetadata;

    const buildResponse = () =>
      ({
        cookie: jest.fn(),
        redirect: jest.fn(),
      }) as unknown as Response;

    it.each(Object.values(GoogleLoginRedirectErrorCode))(
      'redireciona ao frontend com error=%s sem iniciar sessão nem definir cookies',
      async errorCode => {
        const response = buildResponse();
        const request = { user: { success: false, errorCode } } as unknown as Request;

        await controller.googleAuthCallback(request, response, sessionInfo);

        expect(response.redirect).toHaveBeenCalledWith(`https://app.example.com/auth/callback?error=${errorCode}`);
        expect(signInUseCase.execute).not.toHaveBeenCalled();
        expect(response.cookie).not.toHaveBeenCalled();
      },
    );

    it('emite sessão, define cookies e redireciona sem error quando o login tem sucesso', async () => {
      const response = buildResponse();
      const user = User.reconstitute(
        {
          userName: null,
          firstName: null,
          lastName: null,
          email: Email.reconstitute('user@example.com'),
          status: UserStatus.PENDING_PROFILE,
          avatarAssetId: null,
          authProviders: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        'user-id',
      );
      const request = { user: { success: true, user } } as unknown as Request;

      await controller.googleAuthCallback(request, response, sessionInfo);

      expect(signInUseCase.execute).toHaveBeenCalledWith({
        userId: 'user-id',
        email: 'user@example.com',
        status: UserStatus.PENDING_PROFILE,
        credentialVersion: user.credentialVersion,
        sessionMetadata: sessionInfo,
      });
      expect(response.cookie).toHaveBeenCalledTimes(2);
      expect(response.redirect).toHaveBeenCalledWith('https://app.example.com/auth/callback');
    });
  });
});
