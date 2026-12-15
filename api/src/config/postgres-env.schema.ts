import Joi from 'joi';

const positiveInteger = () => Joi.number().integer().min(1).optional();

/**
 * Chaves de validação do PostgreSQL, compartilhadas por API e worker.
 * Extraídas do schema principal para poderem ser exercitadas isoladamente.
 *
 * Os limites do pool não têm default aqui: o padrão depende de `PROCESS_ROLE` e é
 * resolvido em `database.config.ts`.
 */
export const postgresEnvSchema = {
  POSTGRES_HOST: Joi.string().required(),
  POSTGRES_PORT: Joi.number().required(),
  POSTGRES_USER: Joi.string().required(),
  POSTGRES_PASSWORD: Joi.string().required(),
  POSTGRES_DB: Joi.string().required(),
  // Sem default: ausente preserva o padrão por ambiente (TLS apenas em produção).
  POSTGRES_SSL: Joi.boolean().optional(),
  POSTGRES_POOL_MAX: positiveInteger(),
  POSTGRES_CONNECTION_TIMEOUT_MS: positiveInteger(),
  POSTGRES_IDLE_TIMEOUT_MS: positiveInteger(),
  POSTGRES_STATEMENT_TIMEOUT_MS: positiveInteger(),
  POSTGRES_QUERY_TIMEOUT_MS: positiveInteger(),
  POSTGRES_CONNECT_RETRY_ATTEMPTS: positiveInteger(),
  POSTGRES_CONNECT_RETRY_DELAY_MS: positiveInteger(),
};
