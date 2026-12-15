import Joi from 'joi';

/**
 * Chaves de validação do monitor de dependências e do backoff dos pollers (somente worker).
 * Todas opcionais, com os padrões documentados em `docs/configuration.md`.
 */
export const workerResilienceEnvSchema = {
  DEPENDENCY_MONITOR_INTERVAL_MS: Joi.number().integer().min(100).default(15000),
  DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS: Joi.number().integer().min(50).default(2000),
  DEPENDENCY_MONITOR_FAILURE_THRESHOLD: Joi.number().integer().min(1).default(3),
  DEPENDENCY_MONITOR_RECOVERY_THRESHOLD: Joi.number().integer().min(1).default(2),
  WORKER_POLLER_BACKOFF_MAX_MS: Joi.number().integer().min(1000).default(60000),
};
