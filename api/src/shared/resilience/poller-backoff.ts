/** Identificadores estáveis (baixa cardinalidade) dos pollers que usam backoff, usados nos logs. */
export const WorkerPollerNames = {
  OUTBOX: 'outbox',
  EMAIL_RECONCILER: 'email-reconciler',
  ASSET_RECONCILER: 'asset-reconciler',
  WORKER_HEARTBEAT: 'worker-heartbeat',
} as const;

export type WorkerPollerName = (typeof WorkerPollerNames)[keyof typeof WorkerPollerNames];

/** A cada N falhas seguidas de uma mesma sequência o poller reanuncia a falha (visibilidade de falha persistente). */
export const POLLER_FAILURE_REMINDER_EVERY = 10;

/**
 * Folga do alinhamento com o `setInterval` do poller: o timer dispara com pequeno jitter em relação ao
 * início do ciclo, então a janela de backoff é liberada um pouco antes do tick que a encerra.
 */
const TICK_JITTER_TOLERANCE_MS = 50;

export const PollerBackoffTransitions = {
  FAILING: 'FAILING',
  STILL_FAILING: 'STILL_FAILING',
  RECOVERED: 'RECOVERED',
} as const;

export type PollerBackoffTransition = (typeof PollerBackoffTransitions)[keyof typeof PollerBackoffTransitions];

export interface PollerBackoffResult {
  /**
   * FAILING no primeiro erro da sequência, STILL_FAILING a cada `POLLER_FAILURE_REMINDER_EVERY` falhas seguidas
   * e RECOVERED no primeiro sucesso após a sequência.
   */
  transition: PollerBackoffTransition | null;
  consecutiveFailures: number;
  /** Espera até a próxima tentativa permitida; 0 quando o poller voltou ao ritmo normal. */
  nextAttemptInMs: number;
}

/**
 * Backoff exponencial puro para pollers periódicos.
 *
 * O timer do poller continua no intervalo normal; antes de trabalhar, o ciclo consulta
 * `canAttempt()`. Após `n` falhas seguidas a próxima tentativa só é permitida depois de
 * `min(base * 2^n, max)` ms (nunca abaixo do intervalo normal), contados a partir do INÍCIO do ciclo que falhou:
 * assim, com `max == base`, uma falha isolada não faz o poller pular o próximo tick do `setInterval`.
 */
export class PollerBackoff {
  private consecutiveFailures = 0;
  private nextAttemptAt = 0;

  private readonly tickJitterToleranceMs: number;

  constructor(
    private readonly baseIntervalMs: number,
    private readonly maxIntervalMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.tickJitterToleranceMs = Math.min(TICK_JITTER_TOLERANCE_MS, Math.floor(baseIntervalMs / 4));
  }

  get failures(): number {
    return this.consecutiveFailures;
  }

  canAttempt(): boolean {
    return this.now() + this.tickJitterToleranceMs >= this.nextAttemptAt;
  }

  /** `cycleStartedAt` é o instante em que o ciclo que falhou começou (padrão: agora). */
  recordFailure(cycleStartedAt: number = this.now()): PollerBackoffResult {
    const isFirstFailure = this.consecutiveFailures === 0;
    this.consecutiveFailures += 1;

    const exponentialDelayMs = this.baseIntervalMs * 2 ** Math.min(this.consecutiveFailures, 30);
    const nextAttemptInMs = Math.max(this.baseIntervalMs, Math.min(exponentialDelayMs, this.maxIntervalMs));
    this.nextAttemptAt = cycleStartedAt + nextAttemptInMs;

    return {
      transition: this.resolveFailureTransition(isFirstFailure),
      consecutiveFailures: this.consecutiveFailures,
      nextAttemptInMs,
    };
  }

  private resolveFailureTransition(isFirstFailure: boolean): PollerBackoffTransition | null {
    if (isFirstFailure) {
      return PollerBackoffTransitions.FAILING;
    }

    return this.consecutiveFailures % POLLER_FAILURE_REMINDER_EVERY === 0
      ? PollerBackoffTransitions.STILL_FAILING
      : null;
  }

  recordSuccess(): PollerBackoffResult {
    const wasFailing = this.consecutiveFailures > 0;
    const consecutiveFailures = this.consecutiveFailures;
    this.consecutiveFailures = 0;
    this.nextAttemptAt = 0;

    return {
      transition: wasFailing ? PollerBackoffTransitions.RECOVERED : null,
      consecutiveFailures,
      nextAttemptInMs: 0,
    };
  }
}

const MAX_ERROR_CODE_LENGTH = 32;
const SAFE_ERROR_CODE_PATTERN = /^[A-Za-z0-9_]+$/;

const readSafeCode = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length <= MAX_ERROR_CODE_LENGTH && SAFE_ERROR_CODE_PATTERN.test(value)
    ? value
    : undefined;

/**
 * Código diagnóstico seguro do erro: SQLSTATE (`driverError.code` do TypeORM) ou errno do Node (`code`).
 * Só devolve strings curtas alfanuméricas; nunca mensagem, stack, query ou parâmetros.
 */
export const resolvePollerErrorCode = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }

  const { code, driverError } = error as { code?: unknown; driverError?: { code?: unknown } | null };

  return readSafeCode(code) ?? (typeof driverError === 'object' ? readSafeCode(driverError?.code) : undefined);
};

/** Nome seguro do erro para logs de pollers: nunca inclui a mensagem bruta do driver. */
export const resolvePollerErrorName = (error: unknown): string => (error instanceof Error ? error.name : typeof error);
