import { ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  GoogleLoginRedirectErrorCode,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import {
  GOOGLE_OAUTH_MISSING_AUTHORIZATION_RESPONSE,
  resolveGoogleOAuthCallbackFailureName,
  logGoogleOAuthCallbackFailure,
} from '@/modules/auth/infrastructure/guards/google-oauth-callback-failure';
import { GoogleOAuthRequest } from '@/modules/auth/infrastructure/strategies/google-oauth-request.interface';
import { GoogleLoginAuthPayload } from '@/modules/auth/infrastructure/strategies/google.strategy';

@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  private readonly logger = new Logger(GoogleAuthGuard.name);

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<GoogleOAuthRequest>();

    // Sem `code` nem `error` o Passport abriria um novo fluxo de autorização a partir do callback.
    if (!request.query.code && !request.query.error) {
      logGoogleOAuthCallbackFailure(this.logger, GoogleOAuthFlows.LOGIN, GOOGLE_OAUTH_MISSING_AUTHORIZATION_RESPONSE);
      request.user = {
        success: false,
        errorCode: GoogleLoginRedirectErrorCode.GOOGLE_OAUTH_FAILED,
      } satisfies GoogleLoginAuthPayload as unknown as Express.User;

      return true;
    }

    return super.canActivate(context);
  }

  handleRequest<TUser = GoogleLoginAuthPayload>(
    err: unknown,
    user: TUser,
    info: unknown,
    context: ExecutionContext,
    status?: unknown,
  ): TUser {
    const failureName = resolveGoogleOAuthCallbackFailureName(err, user, info);

    if (failureName) {
      logGoogleOAuthCallbackFailure(this.logger, GoogleOAuthFlows.LOGIN, failureName);

      return { success: false, errorCode: GoogleLoginRedirectErrorCode.GOOGLE_OAUTH_FAILED } as TUser;
    }

    return super.handleRequest(err, user, info, context, status);
  }
}
