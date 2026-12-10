import {
  USER_FIRST_NAME_MAX_LENGTH,
  USER_FIRST_NAME_MIN_LENGTH,
  USER_FIRST_NAME_REGEX,
} from '@/common/models/constants';

/** `true` quando o valor, após trim, respeita tamanho e allowlist de caracteres de `firstName`. */
export function isValidUserFirstName(value: string): boolean {
  const normalized = value.trim();

  return (
    normalized.length >= USER_FIRST_NAME_MIN_LENGTH &&
    normalized.length <= USER_FIRST_NAME_MAX_LENGTH &&
    USER_FIRST_NAME_REGEX.test(normalized)
  );
}
