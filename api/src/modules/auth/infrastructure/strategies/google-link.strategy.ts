import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-google-oauth20';
import { type StateStore } from 'passport-oauth2';
import googleOauthConfig from '@/config/google-oauth.config';
import { RedisService } from '@/database/redis/redis.service';
import {
  AuthProviderAlreadyLinkedError,
  AuthProviderLinkedToAnotherUserError,
} from '@/modules/auth/application/errors';
import { LinkGoogleProviderUseCase } from '@/modules/auth/application/use-cases/link-google-provider/link-google-provider.use-case';
import { GoogleOAuthStateStore } from '@/modules/auth/infrastructure/cache/google-oauth-state.store';
import {
  GoogleLinkRedirectErrorCode,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import { GoogleOAuthRequest } from '@/modules/auth/infrastructure/strategies/google-oauth-request.interface';
import { UserNotFoundError } from '@/modules/users/application/errors';

export type GoogleLinkAuthPayload =
  | {
      success: true;
    }
  | {
      success: false;
      errorCode: GoogleLinkRedirectErrorCode;
    };

@Injectable()
export class GoogleLinkStrategy extends PassportStrategy(Strategy, 'google-link') {
  constructor(
    @Inject(googleOauthConfig.KEY)
    private readonly googleOauthConfiguration: ConfigType<typeof googleOauthConfig>,
    redisService: RedisService,
    private readonly linkGoogleProviderUseCase: LinkGoogleProviderUseCase,
  ) {
    super({
      clientID: googleOauthConfiguration.clientID,
      clientSecret: googleOauthConfiguration.clientSecret,
      callbackURL: googleOauthConfiguration.linkCallbackUri,
      scope: ['email', 'profile'],
      passReqToCallback: true,
      // `state` aleatório de uso único ligado ao navegador e ao usuário por cookie + PKCE (S256).
      pkce: true,
      store: new GoogleOAuthStateStore(redisService, GoogleOAuthFlows.LINK) as unknown as StateStore,
    });
  }

  /**
   * Só é chamado depois de o `GoogleOAuthStateStore` consumir o `state` e confirmar que o
   * navegador e a sessão do callback são os que iniciaram o vínculo.
   */
  async validate(
    req: GoogleOAuthRequest,
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ): Promise<GoogleLinkAuthPayload> {
    const userId = req.googleLinkStateUserId;

    if (!userId) {
      return { success: false, errorCode: GoogleLinkRedirectErrorCode.INVALID_STATE };
    }

    try {
      await this.linkGoogleProviderUseCase.execute({
        userId,
        googleId: profile.id,
      });

      return { success: true };
    } catch (error) {
      if (
        error instanceof AuthProviderAlreadyLinkedError ||
        error instanceof AuthProviderLinkedToAnotherUserError ||
        error instanceof UserNotFoundError
      ) {
        return { success: false, errorCode: GoogleLinkRedirectErrorCode.GOOGLE_PROVIDER_CONFLICT };
      }

      throw error;
    }
  }
}
