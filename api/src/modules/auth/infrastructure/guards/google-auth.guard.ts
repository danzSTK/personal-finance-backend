import { ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  GoogleLoginRedirectErrorCode,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import {
  resolveGoogleOAuthCallbackFailureName,
  logGoogleOAuthCallbackFailure,
} from '@/modules/auth/infrastructure/guards/google-oauth-callback-failure';
import { GoogleLoginAuthPayload } from '@/modules/auth/infrastructure/strategies/google.strategy';

@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  private readonly logger = new Logger(GoogleAuthGuard.name);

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
