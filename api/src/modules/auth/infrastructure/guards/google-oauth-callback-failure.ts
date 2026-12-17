import { Logger } from '@nestjs/common';
import { AuthorizationError, InternalOAuthError, TokenError } from 'passport-oauth2';
import {
  GoogleLinkRedirectErrorCode,
  GoogleOAuthFlow,
} from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import {
  GoogleOAuthStateFailureReason,
  GoogleOAuthStateFailureReasons,
} from '@/modules/auth/infrastructure/constants/google-oauth-state.constants';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';

/**
 * Identificador de log para quando o Passport rejeita a autenticação sem erro
 * (`strategy.fail()`), como `?error=access_denied` (consentimento negado).
 */
export const GOOGLE_OAUTH_PROVIDER_REJECTION = 'ProviderRejection';

/**
 * Identificador de log para um callback sem `code` nem `error` (não é uma resposta do Google).
 */
export const GOOGLE_OAUTH_MISSING_AUTHORIZATION_RESPONSE = 'MissingAuthorizationResponse';

const STATE_FAILURE_REASONS: ReadonlySet<unknown> = new Set(Object.values(GoogleOAuthStateFailureReasons));

/**
 * Motivo de rejeição do `state` informado pelo `GoogleOAuthStateStore` via `fail(info)`, ou `null`.
 */
export function readGoogleOAuthStateFailureReason(info: unknown): GoogleOAuthStateFailureReason | null {
  const reason = (info as { reason?: unknown } | null | undefined)?.reason;

  return STATE_FAILURE_REASONS.has(reason) ? (reason as GoogleOAuthStateFailureReason) : null;
}

/**
 * Código de redirect do vínculo: `missing_state` sem `state`; `invalid_state` para qualquer outra
 * rejeição do `state` (desconhecido, expirado, reutilizado, navegador ou sessão divergente);
 * `null` quando a falha não vem da verificação do `state`.
 */
export function resolveGoogleLinkStateErrorCode(info: unknown): GoogleLinkRedirectErrorCode | null {
  const reason = readGoogleOAuthStateFailureReason(info);

  if (!reason) {
    return null;
  }

  return reason === GoogleOAuthStateFailureReasons.MISSING_STATE
    ? GoogleLinkRedirectErrorCode.MISSING_STATE
    : GoogleLinkRedirectErrorCode.INVALID_STATE;
}

/**
 * Falhas na troca do código OAuth (código inválido/expirado, erro ao chamar o
 * Google) e consentimento negado são entrada do cliente ou do provedor, não erro
 * interno da API. As strategies Google sempre retornam um payload truthy em
 * `validate`, então `!err && !user` só ocorre quando o Passport rejeita o fluxo.
 *
 * Retorna o nome seguro para log, ou `null` quando o erro deve seguir o fluxo padrão.
 */
export function resolveGoogleOAuthCallbackFailureName(err: unknown, user: unknown, info?: unknown): string | null {
  if (err instanceof TokenError || err instanceof AuthorizationError || err instanceof InternalOAuthError) {
    return err.constructor.name;
  }

  if (!err && !user) {
    return readGoogleOAuthStateFailureReason(info) ?? GOOGLE_OAUTH_PROVIDER_REJECTION;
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
