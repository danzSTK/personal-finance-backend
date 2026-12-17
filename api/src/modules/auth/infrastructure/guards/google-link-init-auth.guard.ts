import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GoogleOAuthRequest } from '@/modules/auth/infrastructure/strategies/google-oauth-request.interface';

/**
 * Inicia o vínculo do Google para o usuário autenticado. O `state`, o PKCE e o cookie de
 * correlação com o navegador são gerados pelo `GoogleOAuthStateStore` da strategy `google-link`.
 */
@Injectable()
export class GoogleLinkInitAuthGuard extends AuthGuard('google-link') {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<GoogleOAuthRequest>();

    if (!(request.user as { id?: string } | undefined)?.id) {
      throw new UnauthorizedException('Authenticated user not found');
    }

    return super.canActivate(context);
  }
}
