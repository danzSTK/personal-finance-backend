import { ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  GoogleLinkRedirectErrorCode,
  GoogleOAuthFlows,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import {
  resolveGoogleOAuthCallbackFailureName,
  logGoogleOAuthCallbackFailure,
} from '@/modules/auth/infrastructure/guards/google-oauth-callback-failure';
import { GoogleLinkAuthPayload } from '@/modules/auth/infrastructure/strategies/google-link.strategy';

@Injectable()
export class GoogleLinkAuthGuard extends AuthGuard('google-link') {
  private readonly logger = new Logger(GoogleLinkAuthGuard.name);

  handleRequest<TUser = GoogleLinkAuthPayload>(
    err: unknown,
    user: TUser,
    info: unknown,
    context: ExecutionContext,
    status?: unknown,
  ): TUser {
    const failureName = resolveGoogleOAuthCallbackFailureName(err, user);

    if (failureName) {
      logGoogleOAuthCallbackFailure(this.logger, GoogleOAuthFlows.LINK, failureName);

      return { success: false, errorCode: GoogleLinkRedirectErrorCode.GOOGLE_OAUTH_FAILED } as TUser;
    }

    return super.handleRequest(err, user, info, context, status);
  }
}
