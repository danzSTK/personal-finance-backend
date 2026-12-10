import { type Request } from 'express';

/**
 * Request dos fluxos OAuth do Google. As propriedades extras são preenchidas pelos guards e
 * pelo `GoogleOAuthStateStore` e nunca vêm do cliente.
 */
export interface GoogleOAuthRequest extends Request {
  /** Usuário da sessão (cookie `accessToken`) no callback de vínculo; `null` sem sessão válida. */
  googleLinkSessionUserId?: string | null;

  /** Usuário associado ao `state` consumido, já confrontado com a sessão do callback. */
  googleLinkStateUserId?: string;
}
