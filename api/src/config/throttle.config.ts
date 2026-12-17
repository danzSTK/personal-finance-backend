import { AUTH_CONSTANTS } from '@/common/models/constants/auth.constants';
import { registerAs } from '@nestjs/config';

/** Nome do throttler `default` registrado no `ThrottlerModule`. */
export const DEFAULT_THROTTLER_NAME = 'default';

type AuthThrottleProfileName = keyof typeof AUTH_CONSTANTS.throttles;

/**
 * Valor numérico da variável. O fallback vale somente quando ela está ausente: valores inválidos
 * são rejeitados no boot por `throttleEnvSchema` e nunca chegam aqui.
 */
const numberFromEnv = (name: string, fallback: number): number => {
  const raw = process.env[name];

  return raw === undefined ? fallback : Number(raw);
};

/**
 * Resolve um perfil de throttle de autenticação (`THROTTLE_AUTH_<PERFIL>_*`, em milissegundos).
 * O default de cada campo é o valor de `AUTH_CONSTANTS.throttles`, única fonte dos padrões.
 */
const resolveAuthThrottleProfile = (profile: AuthThrottleProfileName) => {
  const prefix = `THROTTLE_AUTH_${profile.toUpperCase()}`;
  const defaults = AUTH_CONSTANTS.throttles[profile];

  return {
    ttl: numberFromEnv(`${prefix}_TTL`, defaults.ttl),
    limit: numberFromEnv(`${prefix}_LIMIT`, defaults.limit),
    blockDuration: numberFromEnv(`${prefix}_BLOCKED_TTL`, defaults.blockDuration),
  };
};

export default registerAs('throttle', () => ({
  default: {
    ttl: Number(process.env.THROTTLE_DEFAULT_TTL) ? Number(process.env.THROTTLE_DEFAULT_TTL) : null,
    limit: Number(process.env.THROTTLE_DEFAULT_LIMIT) ? Number(process.env.THROTTLE_DEFAULT_LIMIT) : null,
  },
  auth: {
    signin: resolveAuthThrottleProfile('signin'),
    signup: resolveAuthThrottleProfile('signup'),
  },
}));
