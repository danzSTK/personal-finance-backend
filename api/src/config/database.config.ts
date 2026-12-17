import { ProcessRole, ProcessRoles } from '@/common/models/constants/process-role.constants';
import { parsePostgresSslFlag } from '@/database/postgres/postgres-ssl';
import { registerAs } from '@nestjs/config';

export const POSTGRES_STATEMENT_TIMEOUT_MS_BY_ROLE: Readonly<Record<ProcessRole, number>> = {
  [ProcessRoles.API]: 30_000,
  [ProcessRoles.WORKER]: 60_000,
};

export const POSTGRES_APPLICATION_NAME_BY_ROLE: Readonly<Record<ProcessRole, string>> = {
  [ProcessRoles.API]: 'danfy-api',
  [ProcessRoles.WORKER]: 'danfy-worker',
};

/** Folga entre o `statement_timeout` do servidor e a desistência do cliente (`query_timeout`). */
export const POSTGRES_QUERY_TIMEOUT_MARGIN_MS = 5_000;

export const POSTGRES_POOL_DEFAULTS = {
  max: 10,
  connectionTimeoutMs: 5_000,
  idleTimeoutMs: 10_000,
  connectRetryAttempts: 10,
  connectRetryDelayMs: 3_000,
} as const;

export interface DatabaseConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  dbName: string;
  ssl: boolean | undefined;
  applicationName: string;
  pool: {
    max: number;
    connectionTimeoutMs: number;
    idleTimeoutMs: number;
    statementTimeoutMs: number;
    queryTimeoutMs: number;
  };
  connectRetry: {
    attempts: number;
    delayMs: number;
  };
}

const readNumber = (env: NodeJS.ProcessEnv, key: string, defaultValue: number): number => {
  const rawValue = env[key];

  if (rawValue === undefined || rawValue.trim() === '') {
    return defaultValue;
  }

  return Number(rawValue);
};

const resolveProcessRole = (env: NodeJS.ProcessEnv): ProcessRole =>
  env.PROCESS_ROLE === ProcessRoles.WORKER ? ProcessRoles.WORKER : ProcessRoles.API;

/**
 * Resolve a configuração do PostgreSQL a partir do ambiente, com padrões por `PROCESS_ROLE`
 * (`statement_timeout` maior no worker, que executa lotes). Função pura para teste.
 */
export const resolveDatabaseConfig = (env: NodeJS.ProcessEnv): DatabaseConfig => {
  const role = resolveProcessRole(env);
  const statementTimeoutMs = readNumber(
    env,
    'POSTGRES_STATEMENT_TIMEOUT_MS',
    POSTGRES_STATEMENT_TIMEOUT_MS_BY_ROLE[role],
  );

  return {
    host: env.POSTGRES_HOST || 'localhost',
    port: parseInt(env.POSTGRES_PORT!, 10) || 5432,
    username: env.POSTGRES_USER!,
    password: env.POSTGRES_PASSWORD!,
    dbName: env.POSTGRES_DB!,
    ssl: parsePostgresSslFlag(env.POSTGRES_SSL),
    applicationName: POSTGRES_APPLICATION_NAME_BY_ROLE[role],
    pool: {
      max: readNumber(env, 'POSTGRES_POOL_MAX', POSTGRES_POOL_DEFAULTS.max),
      connectionTimeoutMs: readNumber(
        env,
        'POSTGRES_CONNECTION_TIMEOUT_MS',
        POSTGRES_POOL_DEFAULTS.connectionTimeoutMs,
      ),
      idleTimeoutMs: readNumber(env, 'POSTGRES_IDLE_TIMEOUT_MS', POSTGRES_POOL_DEFAULTS.idleTimeoutMs),
      statementTimeoutMs,
      queryTimeoutMs: readNumber(
        env,
        'POSTGRES_QUERY_TIMEOUT_MS',
        statementTimeoutMs + POSTGRES_QUERY_TIMEOUT_MARGIN_MS,
      ),
    },
    connectRetry: {
      attempts: readNumber(env, 'POSTGRES_CONNECT_RETRY_ATTEMPTS', POSTGRES_POOL_DEFAULTS.connectRetryAttempts),
      delayMs: readNumber(env, 'POSTGRES_CONNECT_RETRY_DELAY_MS', POSTGRES_POOL_DEFAULTS.connectRetryDelayMs),
    },
  };
};

export default registerAs('database', (): DatabaseConfig => resolveDatabaseConfig(process.env));
