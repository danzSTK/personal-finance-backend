import {
  POLLER_FAILURE_REMINDER_EVERY,
  PollerBackoff,
  PollerBackoffTransitions,
  resolvePollerErrorCode,
  resolvePollerErrorName,
} from './poller-backoff';

describe('PollerBackoff', () => {
  let nowMs: number;
  let backoff: PollerBackoff;

  beforeEach(() => {
    nowMs = 1_000_000;
    backoff = new PollerBackoff(1_000, 60_000, () => nowMs);
  });

  it('allows the first attempt and keeps allowing attempts while there are no failures', () => {
    expect(backoff.canAttempt()).toBe(true);
    expect(backoff.recordSuccess()).toEqual({ transition: null, consecutiveFailures: 0, nextAttemptInMs: 0 });
    expect(backoff.canAttempt()).toBe(true);
  });

  it('doubles the wait on each consecutive failure up to the configured maximum', () => {
    const waits = Array.from({ length: 9 }, () => backoff.recordFailure().nextAttemptInMs);

    expect(waits).toEqual([2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000, 60_000, 60_000]);
  });

  it('never waits less than the normal interval even when the maximum is lower than it', () => {
    const capped = new PollerBackoff(30_000, 10_000, () => nowMs);

    expect(capped.recordFailure().nextAttemptInMs).toBe(30_000);
  });

  it('blocks attempts until the backoff window has elapsed', () => {
    backoff.recordFailure();

    expect(backoff.canAttempt()).toBe(false);
    nowMs += 1_899;
    expect(backoff.canAttempt()).toBe(false);
    nowMs += 101;
    expect(backoff.canAttempt()).toBe(true);
  });

  it('anchors the window to the cycle start so a single failure at the cap does not skip the next tick', () => {
    // Ativos: intervalo 60 s com teto 60 s. O ciclo começa no tick, leva 3 s para falhar e o próximo tick vem 60 s depois do tick.
    const asset = new PollerBackoff(60_000, 60_000, () => nowMs);
    const tickAt = nowMs;
    nowMs = tickAt + 3_000;

    expect(asset.recordFailure(tickAt)).toMatchObject({ nextAttemptInMs: 60_000 });

    nowMs = tickAt + 60_000;
    expect(asset.canAttempt()).toBe(true);
  });

  it('still skips the intermediate ticks while the exponential window is open', () => {
    const outbox = new PollerBackoff(1_000, 60_000, () => nowMs);
    const tickAt = nowMs;
    nowMs = tickAt + 20;
    outbox.recordFailure(tickAt);

    nowMs = tickAt + 1_000;
    expect(outbox.canAttempt()).toBe(false);
    nowMs = tickAt + 2_000;
    expect(outbox.canAttempt()).toBe(true);
  });

  it('reminds the failure on every 10th consecutive failure of the same streak', () => {
    const transitions = Array.from({ length: 21 }, () => backoff.recordFailure().transition);

    expect(POLLER_FAILURE_REMINDER_EVERY).toBe(10);
    expect(transitions.map((transition, index) => (transition ? index + 1 : null)).filter(Boolean)).toEqual([
      1, 10, 20,
    ]);
    expect(transitions[0]).toBe(PollerBackoffTransitions.FAILING);
    expect(transitions[9]).toBe(PollerBackoffTransitions.STILL_FAILING);
    expect(transitions[19]).toBe(PollerBackoffTransitions.STILL_FAILING);
  });

  it('restarts the reminder cadence after a recovery and emits a single RECOVERED', () => {
    for (let index = 0; index < 12; index += 1) {
      backoff.recordFailure();
    }

    expect(backoff.recordSuccess().transition).toBe(PollerBackoffTransitions.RECOVERED);
    expect(backoff.recordSuccess().transition).toBeNull();

    const transitions = Array.from({ length: 10 }, () => backoff.recordFailure().transition);
    expect(transitions[0]).toBe(PollerBackoffTransitions.FAILING);
    expect(transitions[9]).toBe(PollerBackoffTransitions.STILL_FAILING);
  });

  it('reports FAILING only on the first failure of a streak', () => {
    expect(backoff.recordFailure().transition).toBe(PollerBackoffTransitions.FAILING);
    expect(backoff.recordFailure().transition).toBeNull();
    expect(backoff.recordFailure()).toMatchObject({ transition: null, consecutiveFailures: 3 });
  });

  it('reports RECOVERED only on the first success after a streak and resets the wait', () => {
    backoff.recordFailure();
    backoff.recordFailure();

    expect(backoff.recordSuccess()).toEqual({
      transition: PollerBackoffTransitions.RECOVERED,
      consecutiveFailures: 2,
      nextAttemptInMs: 0,
    });
    expect(backoff.canAttempt()).toBe(true);
    expect(backoff.recordSuccess().transition).toBeNull();
  });

  it('starts a new streak, with a new FAILING transition and the initial wait, after a recovery', () => {
    backoff.recordFailure();
    backoff.recordFailure();
    backoff.recordSuccess();

    expect(backoff.recordFailure()).toMatchObject({
      transition: PollerBackoffTransitions.FAILING,
      consecutiveFailures: 1,
      nextAttemptInMs: 2_000,
    });
  });

  it('does not overflow the delay computation with very long failure streaks', () => {
    for (let index = 0; index < 500; index += 1) {
      backoff.recordFailure();
    }

    expect(backoff.recordFailure().nextAttemptInMs).toBe(60_000);
  });
});

describe('resolvePollerErrorName', () => {
  it('returns the error class name without the raw message', () => {
    class ConnectionError extends Error {}
    const error = new ConnectionError('password authentication failed for user "danfy"');
    error.name = 'ConnectionError';

    expect(resolvePollerErrorName(error)).toBe('ConnectionError');
    expect(resolvePollerErrorName('boom')).toBe('string');
  });
});

describe('resolvePollerErrorCode', () => {
  it('reads the Node errno from error.code', () => {
    expect(
      resolvePollerErrorCode(Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432'), { code: 'ECONNREFUSED' })),
    ).toBe('ECONNREFUSED');
  });

  it('reads the SQLSTATE from driverError.code of a TypeORM QueryFailedError', () => {
    const error = Object.assign(new Error('relation "x" does not exist'), {
      query: 'SELECT secret FROM users',
      parameters: ['p@ss'],
      driverError: { code: '42P01', detail: 'secret detail' },
    });

    expect(resolvePollerErrorCode(error)).toBe('42P01');
  });

  it('prefers error.code over driverError.code', () => {
    expect(resolvePollerErrorCode({ code: 'ETIMEDOUT', driverError: { code: '57P01' } })).toBe('ETIMEDOUT');
  });

  it.each([
    ['no code', new Error('boom')],
    ['numeric code', { code: 500 }],
    ['non-object', 'text'],
    ['null', null],
    ['null driverError', { driverError: null }],
    ['message-like code', { code: 'password authentication failed for user "danfy"' }],
    ['overly long code', { code: 'A'.repeat(33) }],
  ])('returns undefined for %s', (_label, error) => {
    expect(resolvePollerErrorCode(error)).toBeUndefined();
  });
});
