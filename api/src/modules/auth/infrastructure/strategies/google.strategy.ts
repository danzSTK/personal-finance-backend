import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-google-oauth20';
import { type StateStore } from 'passport-oauth2';
import { RedisService } from '@/database/redis/redis.service';
import googleOauthConfig from '@/config/google-oauth.config';
import { AccountLinkRequiredError, GoogleEmailNotVerifiedError } from '@/modules/auth/application/errors';
import { type OAuthCallbackEmail } from '@/modules/auth/application/use-cases/oauth-callback/oauth-callback.dto';
import { OAuthCallbackUseCase } from '@/modules/auth/application/use-cases/oauth-callback/oauth-callback.use-case';
import { GoogleOAuthStateStore } from '@/modules/auth/infrastructure/cache/google-oauth-state.store';
import {
  GoogleLoginRedirectErrorCode,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import { User } from '@/modules/users/domain/entities/user.entity';

export type GoogleLoginAuthPayload =
  | {
      success: true;
      user: User;
    }
  | {
      success: false;
      errorCode: GoogleLoginRedirectErrorCode;
    };

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    @Inject(googleOauthConfig.KEY)
    private readonly googleOauthConfiguration: ConfigType<typeof googleOauthConfig>,
    private readonly oauthCallbackUseCase: OAuthCallbackUseCase,
    redisService: RedisService,
  ) {
    super({
      clientID: googleOauthConfiguration.clientID,
      clientSecret: googleOauthConfiguration.clientSecret,
      callbackURL: googleOauthConfiguration.callbackURL,
      scope: ['email', 'profile'],
      // `state` aleatório de uso único ligado ao navegador por cookie + PKCE (S256).
      pkce: true,
      store: new GoogleOAuthStateStore(redisService, GoogleOAuthFlows.LOGIN) as unknown as StateStore,
    });
  }

  /**
   * 🧠 FLUXO:
   * 1. Usuário autoriza no Google
   * 2. Google redireciona com código
   * 3. Passport troca código por accessToken
   * 4. Google retorna perfil do usuário
   * 5. validate() é chamado com os dados
   * 6. O payload retornado é anexado em req.user (sucesso ou falha de negócio)
   */
  async validate(_accessToken: string, _refreshToken: string, profile: Profile): Promise<GoogleLoginAuthPayload> {
    try {
      const user = await this.oauthCallbackUseCase.execute({
        googleId: profile.id,
        name: profile.displayName,
        emails: this.normalizeEmails(profile.emails),
      });

      return { success: true, user };
    } catch (error) {
      if (error instanceof AccountLinkRequiredError) {
        return { success: false, errorCode: GoogleLoginRedirectErrorCode.ACCOUNT_LINK_REQUIRED };
      }

      if (error instanceof GoogleEmailNotVerifiedError) {
        return { success: false, errorCode: GoogleLoginRedirectErrorCode.GOOGLE_EMAIL_NOT_VERIFIED };
      }

      throw error;
    }
  }

  private normalizeEmails(emails: Profile['emails']): OAuthCallbackEmail[] {
    return (emails ?? []).flatMap(email =>
      email.value ? [{ value: email.value, verified: email.verified === true }] : [],
    );
  }
}
