import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Inicia o login com Google. O `state`, o PKCE e o cookie de correlação com o
 * navegador são gerados pelo `GoogleOAuthStateStore` da strategy `google`.
 */
@Injectable()
export class GoogleLoginInitAuthGuard extends AuthGuard('google') {}
