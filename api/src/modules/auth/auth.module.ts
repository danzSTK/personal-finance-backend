import { Module } from '@nestjs/common';
import { JwtModule, type JwtSignOptions } from '@nestjs/jwt';
import { ConfigModule, ConfigType } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import jwtConfig from '@/config/jwt.config';
import { UsersModule } from '../users/users.module';
import { CommonModule } from '@/common/common.module';
import { NotificationsModule } from '@/modules/notifications/notifications.module';
import { OutboxModule } from '@/shared/outbox';
import { AuthEmailVerificationCoreModule } from './auth-email-verification-core.module';
import { AuthPasswordChangeCoreModule } from './auth-password-change-core.module';
import { AuthSessionCoreModule } from './auth-session-core.module';

// Application — Use Cases
import { GenerateTokenUseCase } from './application/use-cases/generate-token/generate-token.use-case';
import { SignUpUseCase } from './application/use-cases/sign-up/sign-up.use-case';
import { SignInUseCase } from './application/use-cases/sign-in/sign-in.use-case';
import { LogoutUseCase } from './application/use-cases/logout/logout.use-case';
import { RefreshTokensUseCase } from './application/use-cases/refresh-tokens/refresh-tokens.use-case';
import { GetActiveSessionsUseCase } from './application/use-cases/get-active-sessions/get-active-sessions.use-case';
import { RevokeSessionUseCase } from './application/use-cases/revoke-session/revoke-session.use-case';
import { ValidateCredentialsUseCase } from './application/use-cases/validate-credentials/validate-credentials.use-case';
import { OAuthCallbackUseCase } from './application/use-cases/oauth-callback/oauth-callback.use-case';
import { LinkEmailProviderUseCase } from './application/use-cases/link-email-provider/link-email-provider.use-case';
import { LinkGoogleProviderUseCase } from './application/use-cases/link-google-provider/link-google-provider.use-case';
import { RefreshTokenValidationService } from './application/services/refresh-token-validation.service';
import { ConfirmEmailVerificationUseCase } from './application/use-cases/confirm-email-verification/confirm-email-verification.use-case';
import { ResendEmailVerificationUseCase } from './application/use-cases/resend-email-verification/resend-email-verification.use-case';
import { ChangeUserPasswordUseCase } from './application/use-cases/change-user-password/change-user-password.use-case';
import { GetPasswordChangeStatusUseCase } from './application/use-cases/get-password-change-status/get-password-change-status.use-case';
import { GetEmailVerificationResendStatusUseCase } from './application/use-cases/get-email-verification-resend-status/get-email-verification-resend-status.use-case';

// Infrastructure — Strategies
import { LocalStrategy } from './infrastructure/strategies/local.strategy';
import { JwtStrategy } from './infrastructure/strategies/jwt.strategy';
import { JwtRefreshStrategy } from './infrastructure/strategies/jwt-refresh.strategy';
import { GoogleStrategy } from './infrastructure/strategies/google.strategy';
import { GoogleLinkStrategy } from './infrastructure/strategies/google-link.strategy';
import { GoogleLinkAuthGuard } from './infrastructure/guards/google-link-auth.guard';
import { GoogleLinkInitAuthGuard } from './infrastructure/guards/google-link-init-auth.guard';

// Presentation
import { AuthController } from './presentation/http/auth.controller';
import { PasswordChangeCostGuard } from './presentation/guards/password-change-cost.guard';
import { JWT_SIGNING_ALGORITHM } from './domain/constants/jwt-token-type.constants';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [jwtConfig.KEY],
      useFactory: (jwtConfiguration: ConfigType<typeof jwtConfig>) => ({
        secret: jwtConfiguration.accessSecret,
        signOptions: {
          algorithm: JWT_SIGNING_ALGORITHM,
          expiresIn: jwtConfiguration.accessExpiresIn,
          issuer: jwtConfiguration.issuer,
        } as JwtSignOptions,
        verifyOptions: {
          issuer: jwtConfiguration.issuer,
          algorithms: [JWT_SIGNING_ALGORITHM],
        },
      }),
    }),
    UsersModule,
    CommonModule,
    NotificationsModule,
    AuthEmailVerificationCoreModule,
    AuthPasswordChangeCoreModule,
    AuthSessionCoreModule,
    OutboxModule,
    PassportModule,
  ],
  controllers: [AuthController],
  providers: [
    // Use Cases
    ConfirmEmailVerificationUseCase,
    ResendEmailVerificationUseCase,
    GenerateTokenUseCase,
    SignUpUseCase,
    SignInUseCase,
    LogoutUseCase,
    RefreshTokensUseCase,
    GetActiveSessionsUseCase,
    RevokeSessionUseCase,
    ValidateCredentialsUseCase,
    OAuthCallbackUseCase,
    LinkEmailProviderUseCase,
    LinkGoogleProviderUseCase,
    RefreshTokenValidationService,
    ChangeUserPasswordUseCase,
    GetPasswordChangeStatusUseCase,
    GetEmailVerificationResendStatusUseCase,

    // Strategies
    LocalStrategy,
    JwtStrategy,
    JwtRefreshStrategy,
    GoogleStrategy,
    GoogleLinkStrategy,
    GoogleLinkAuthGuard,
    GoogleLinkInitAuthGuard,
    PasswordChangeCostGuard,
  ],
  exports: [AuthSessionCoreModule],
})
export class AuthModule {}
