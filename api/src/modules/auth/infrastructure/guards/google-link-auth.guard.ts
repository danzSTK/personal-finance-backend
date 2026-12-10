import { ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  GoogleLinkRedirectErrorCode,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import {
  GOOGLE_OAUTH_MISSING_AUTHORIZATION_RESPONSE,
  resolveGoogleLinkStateErrorCode,
  resolveGoogleOAuthCallbackFailureName,
  logGoogleOAuthCallbackFailure,
} from '@/modules/auth/infrastructure/guards/google-oauth-callback-failure';
import { GoogleOAuthRequest } from '@/modules/auth/infrastructure/strategies/google-oauth-request.interface';
import { GoogleLinkAuthPayload } from '@/modules/auth/infrastructure/strategies/google-link.strategy';
import { User } from '@/modules/users/domain/entities/user.entity';

/**
 * Resolve a sessão (cookie `accessToken`) no callback público de vínculo sem nunca rejeitar:
 * token ausente, inválido, expirado ou revogado resulta em "sem sessão".
 */
class GoogleLinkSessionGuard extends AuthGuard('jwt') {
  handleRequest<TUser = User>(_err: unknown, user: TUser | false): TUser | null {
    return user || null;
  }
}

@Injectable()
export class GoogleLinkAuthGuard extends AuthGuard('google-link') {
  private readonly logger = new Logger(GoogleLinkAuthGuard.name);
  private readonly sessionGuard = new GoogleLinkSessionGuard();

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<GoogleOAuthRequest>();

    // Sem `code` nem `error` o Passport abriria um novo fluxo de autorização a partir do callback.
    if (!request.query.code && !request.query.error) {
      logGoogleOAuthCallbackFailure(this.logger, GoogleOAuthFlows.LINK, GOOGLE_OAUTH_MISSING_AUTHORIZATION_RESPONSE);
      request.user = {
        success: false,
        errorCode: GoogleLinkRedirectErrorCode.GOOGLE_OAUTH_FAILED,
      } satisfies GoogleLinkAuthPayload as unknown as Express.User;

      return true;
    }

    await this.sessionGuard.canActivate(context);
    request.googleLinkSessionUserId = (request.user as User | null | undefined)?.id ?? null;
    request.user = undefined;

    return (await super.canActivate(context)) as boolean;
  }

  handleRequest<TUser = GoogleLinkAuthPayload>(
    err: unknown,
    user: TUser,
    info: unknown,
    context: ExecutionContext,
    status?: unknown,
  ): TUser {
    const failureName = resolveGoogleOAuthCallbackFailureName(err, user, info);

    if (failureName) {
      logGoogleOAuthCallbackFailure(this.logger, GoogleOAuthFlows.LINK, failureName);

      return {
        success: false,
        errorCode: resolveGoogleLinkStateErrorCode(info) ?? GoogleLinkRedirectErrorCode.GOOGLE_OAUTH_FAILED,
      } as TUser;
    }

    return super.handleRequest(err, user, info, context, status);
  }
}
