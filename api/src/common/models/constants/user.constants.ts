export const USER_NAME_REGEX = /^[a-zA-Z0-9_-]+$/;
export const USER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const USER_NAME_MIN_LENGTH = 3;
export const USER_NAME_MAX_LENGTH = 50;

export const USER_EMAIL_MAX_LENGTH = 255;

export const USER_FIRST_NAME_MIN_LENGTH = 2;
export const USER_FIRST_NAME_MAX_LENGTH = 50;
/**
 * Allowlist de `firstName`: letras Unicode e marcas combinantes, separadas por espaço, hífen ou apóstrofo
 * (`'` ou `’`). O valor é exibido na saudação de e-mails transacionais, então texto livre (URLs, `<`, `>`, `/`, `:`,
 * dígitos, quebras de linha) é rejeitado, assim como as palavras `http`, `https` e `www`. Aplicar sobre o valor já aparado (trim).
 */
export const USER_FIRST_NAME_REGEX = /^(?!.*\b(?:https?|www)\b)[\p{L}\p{M}]+(?:[ '’-][\p{L}\p{M}]+)*$/iu;
export const USER_FIRST_NAME_PATTERN_MESSAGE =
  "First name may contain only letters, spaces, hyphens and apostrophes (e.g. 'Ana-Maria', \"D'Ávila\").";

export const USER_LAST_NAME_MIN_LENGTH = 2;
export const USER_LAST_NAME_MAX_LENGTH = 255;

export const USER_PASSWORD_MIN_LENGTH = 6;
export const USER_PASSWORD_MAX_LENGTH = 50;
export const USER_PASSWORD_MAX_UTF8_BYTES = 72;

export const CHANGER_USERNAME_THROTTLE_TIME_MS = 60_000; // 1 minute
export const CHANGER_USERNAME_THROTTLE_LIMIT = 3; // 3 attempts
export const CHANGER_USERNAME_THROTTLE_BLOCK_TIME_MS = 60_000 * 10; // 10 minute

export const USER_CHANGER_AVATAR_THROTTLE_TIME_MS = 60_000; // 1 minute
export const USER_CHANGER_AVATAR_THROTTLE_LIMIT = 3; // 3 attempts
export const USER_CHANGER_AVATAR_THROTTLE_BLOCK_TIME_MS = 60_000 * 60; // 1 hour block time
