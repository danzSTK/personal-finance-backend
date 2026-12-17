export const HealthCheckStatuses = {
  UP: 'up',
  DOWN: 'down',
} as const;

export type HealthCheckStatus = (typeof HealthCheckStatuses)[keyof typeof HealthCheckStatuses];

export const ReadinessStatuses = {
  OK: 'ok',
  ERROR: 'error',
} as const;

export type ReadinessStatus = (typeof ReadinessStatuses)[keyof typeof ReadinessStatuses];

/** Limite de cada sonda de dependência (`SELECT 1` no PostgreSQL, `PING` no Redis). */
export const READINESS_PROBE_TIMEOUT_MS = 1_000;

/** Heap acima disso indica processo degradado (mesmo limite do indicador anterior). */
export const READINESS_HEAP_LIMIT_BYTES = 300 * 1024 * 1024;

export const REDIS_PONG_REPLY = 'PONG';

/** Proxies e clientes não devem reutilizar a resposta: o cache é interno ao serviço. */
export const READINESS_CACHE_CONTROL = 'no-cache, no-store, must-revalidate';
