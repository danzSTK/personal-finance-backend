import Joi from 'joi';

const positiveInteger = () => Joi.number().integer().positive().optional();

/**
 * Chaves de validação do rate limiting, extraídas do schema principal para poderem ser
 * exercitadas isoladamente. Todos os valores de tempo são milissegundos.
 *
 * `THROTTLE_AUTH_*` não têm default aqui: ausente vale o default de `AUTH_CONSTANTS.throttles`,
 * resolvido em `throttle.config.ts`. Valor presente e inválido derruba o boot.
 */
export const throttleEnvSchema = {
  THROTTLE_DEFAULT_TTL: Joi.number().default(60000),
  THROTTLE_DEFAULT_LIMIT: Joi.number().default(20),
  THROTTLE_AUTH_SIGNIN_TTL: positiveInteger(),
  THROTTLE_AUTH_SIGNIN_LIMIT: positiveInteger(),
  THROTTLE_AUTH_SIGNIN_BLOCKED_TTL: positiveInteger(),
  THROTTLE_AUTH_SIGNUP_TTL: positiveInteger(),
  THROTTLE_AUTH_SIGNUP_LIMIT: positiveInteger(),
  THROTTLE_AUTH_SIGNUP_BLOCKED_TTL: positiveInteger(),
};
