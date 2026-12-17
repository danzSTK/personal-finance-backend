import { registerAs } from '@nestjs/config';
import Joi from 'joi';

export const DEFAULT_HEALTH_READINESS_CACHE_TTL_MS = 5_000;

export interface HealthConfig {
  readiness: {
    cacheTtlMs: number;
  };
}

export const healthEnvSchema = {
  HEALTH_READINESS_CACHE_TTL_MS: Joi.number().integer().min(0).default(DEFAULT_HEALTH_READINESS_CACHE_TTL_MS),
};

export default registerAs('health', (): HealthConfig => {
  const rawValue = process.env.HEALTH_READINESS_CACHE_TTL_MS;

  return {
    readiness: {
      cacheTtlMs:
        rawValue === undefined || rawValue.trim() === '' ? DEFAULT_HEALTH_READINESS_CACHE_TTL_MS : Number(rawValue),
    },
  };
});
