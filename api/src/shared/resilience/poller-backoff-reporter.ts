import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';
import type { LoggerService } from '@nestjs/common';
import {
  PollerBackoff,
  PollerBackoffTransitions,
  resolvePollerErrorCode,
  resolvePollerErrorName,
  type WorkerPollerName,
} from './poller-backoff';

/**
 * Registra o sucesso do ciclo e loga `WORKER_POLLER_RECOVERED` apenas no primeiro sucesso
 * depois de uma sequência de falhas.
 */
export const reportPollerSuccess = (logger: LoggerService, backoff: PollerBackoff, poller: WorkerPollerName): void => {
  const { transition, consecutiveFailures } = backoff.recordSuccess();
  if (transition === PollerBackoffTransitions.RECOVERED) {
    logger.log({
      event: ObservabilityLogEvents.WORKER_POLLER_RECOVERED,
      poller,
      previousConsecutiveFailures: consecutiveFailures,
    });
  }
};

/**
 * Registra a falha do ciclo, aplica o backoff e loga `WORKER_POLLER_FAILING` na primeira falha da sequência
 * (error) e a cada `POLLER_FAILURE_REMINDER_EVERY` falhas seguidas (warn), para falhas persistentes não
 * dependentes do monitor continuarem visíveis. Inclui só `errorName`/`errorCode`: nunca mensagem bruta,
 * stack, query ou parâmetros.
 *
 * `cycleStartedAt` é o início do ciclo que falhou e ancora a janela de backoff ao tick do timer.
 */
export const reportPollerFailure = (
  logger: LoggerService,
  backoff: PollerBackoff,
  poller: WorkerPollerName,
  error: unknown,
  cycleStartedAt: number,
): void => {
  const { transition, consecutiveFailures, nextAttemptInMs } = backoff.recordFailure(cycleStartedAt);
  if (transition !== PollerBackoffTransitions.FAILING && transition !== PollerBackoffTransitions.STILL_FAILING) {
    return;
  }

  const payload = {
    event: ObservabilityLogEvents.WORKER_POLLER_FAILING,
    poller,
    consecutiveFailures,
    nextAttemptInMs,
    errorName: resolvePollerErrorName(error),
    errorCode: resolvePollerErrorCode(error),
  };

  if (transition === PollerBackoffTransitions.FAILING) {
    logger.error(payload);
  } else {
    logger.warn(payload);
  }
};
