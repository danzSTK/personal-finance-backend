import { Logger } from '@nestjs/common';
import { AuthorizationError, InternalOAuthError, TokenError } from 'passport-oauth2';
import { GoogleOAuthFlow } from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';

/**
 * Identificador de log para quando o Passport rejeita a autenticação sem erro
 * (`strategy.fail()`), como `?error=access_denied` (consentimento negado).
 */
export const GOOGLE_OAUTH_PROVIDER_REJECTION = 'ProviderRejection';

/**
 * Falhas na troca do código OAuth (código inválido/expirado, erro ao chamar o
 * Google) e consentimento negado são entrada do cliente ou do provedor, não erro
 * interno da API. As strategies Google sempre retornam um payload truthy em
 * `validate`, então `!err && !user` só ocorre quando o Passport rejeita o fluxo.
 *
 * Retorna o nome seguro para log, ou `null` quando o erro deve seguir o fluxo padrão.
 */
export function resolveGoogleOAuthCallbackFailureName(err: unknown, user: unknown): string | null {
  if (err instanceof TokenError || err instanceof AuthorizationError || err instanceof InternalOAuthError) {
    return err.constructor.name;
  }

  if (!err && !user) {
    return GOOGLE_OAUTH_PROVIDER_REJECTION;
  }

  return null;
}

/**
 * Zero-PII: registra apenas o fluxo e o nome da falha; nunca `code`, `state`,
 * query, mensagem do Google ou e-mail.
 */
export function logGoogleOAuthCallbackFailure(logger: Logger, flow: GoogleOAuthFlow, errorName: string): void {
  logger.warn({
    event: ObservabilityLogEvents.GOOGLE_OAUTH_CALLBACK_FAILED,
    flow,
    errorName,
  });
}
