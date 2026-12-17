/** Bytes aleatórios (256 bits) de `state` e do nonce de navegador. */
export const GOOGLE_OAUTH_RANDOM_BYTES = 32;

/** Formato de 32 bytes em base64url; rejeita `state` malformado antes de consultar o Redis. */
export const GOOGLE_OAUTH_STATE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Motivos (seguros para log) de rejeição do `state` OAuth do Google. */
export const GoogleOAuthStateFailureReasons = {
  MISSING_STATE: 'MissingState',
  INVALID_STATE: 'InvalidState',
  BROWSER_MISMATCH: 'BrowserMismatch',
  SESSION_MISMATCH: 'SessionMismatch',
} as const;

export type GoogleOAuthStateFailureReason =
  (typeof GoogleOAuthStateFailureReasons)[keyof typeof GoogleOAuthStateFailureReasons];
