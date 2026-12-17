import { ProcessRoles } from '@/common/models/constants/process-role.constants';

export const PRODUCTION_MIN_AUTH_SECRET_LENGTH = 43;
export const NON_PRODUCTION_MIN_AUTH_SECRET_LENGTH = 32;

export const FORBIDDEN_PRODUCTION_SECRET_PREFIXES = ['replace_with_', 'example_', 'container-smoke-', 'ci-'] as const;

export const FORBIDDEN_PRODUCTION_SECRET_EXACT_VALUES = ['test-password-change-hmac-secret-32-characters'] as const;

const AUTH_SECRET_ENV_KEYS = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET',
] as const;

const readTrimmedSecret = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const isForbiddenProductionSecret = (trimmedSecret: string): boolean => {
  const normalized = trimmedSecret.toLowerCase();

  if (FORBIDDEN_PRODUCTION_SECRET_PREFIXES.some(prefix => normalized.startsWith(prefix))) {
    return true;
  }

  return FORBIDDEN_PRODUCTION_SECRET_EXACT_VALUES.some(exact => normalized === exact);
};

/**
 * Valida invariantes de segurança dos segredos de autenticação da API no boot.
 * Mensagens de erro referenciam exclusivamente nomes de variáveis de ambiente
 * e nunca ecoam o valor dos segredos.
 */
export const getAuthSecretsConfigInvariantError = (value: Record<string, unknown>): string | null => {
  const role = value.PROCESS_ROLE === ProcessRoles.WORKER ? ProcessRoles.WORKER : ProcessRoles.API;

  if (role !== ProcessRoles.API) {
    return null;
  }

  const isProduction = value.NODE_ENV === 'production';
  const minLength = isProduction ? PRODUCTION_MIN_AUTH_SECRET_LENGTH : NON_PRODUCTION_MIN_AUTH_SECRET_LENGTH;

  const secrets = {
    JWT_ACCESS_SECRET: readTrimmedSecret(value.JWT_ACCESS_SECRET),
    JWT_REFRESH_SECRET: readTrimmedSecret(value.JWT_REFRESH_SECRET),
    PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET: readTrimmedSecret(value.PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET),
  };

  for (const key of AUTH_SECRET_ENV_KEYS) {
    if (secrets[key].length < minLength) {
      return isProduction
        ? `${key} must have at least ${PRODUCTION_MIN_AUTH_SECRET_LENGTH} non-whitespace characters in production`
        : `${key} must have at least ${NON_PRODUCTION_MIN_AUTH_SECRET_LENGTH} non-whitespace characters`;
    }
  }

  if (secrets.JWT_ACCESS_SECRET === secrets.JWT_REFRESH_SECRET) {
    return 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct';
  }

  if (!isProduction) {
    return null;
  }

  for (const key of AUTH_SECRET_ENV_KEYS) {
    if (isForbiddenProductionSecret(secrets[key])) {
      return `${key} must not use a placeholder or test default value in production`;
    }
  }

  if (secrets.PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET === secrets.JWT_ACCESS_SECRET) {
    return 'PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET must differ from JWT_ACCESS_SECRET in production';
  }

  if (secrets.PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET === secrets.JWT_REFRESH_SECRET) {
    return 'PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET must differ from JWT_REFRESH_SECRET in production';
  }

  return null;
};
