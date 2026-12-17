import { Logger } from '@nestjs/common';
import { PollerBackoff, WorkerPollerNames } from './poller-backoff';
import { reportPollerFailure, reportPollerSuccess } from './poller-backoff-reporter';

describe('poller backoff reporter', () => {
  const logger = new Logger('ReporterTest');
  let nowMs: number;
  let backoff: PollerBackoff;
  let error: jest.SpyInstance;
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;

  const fail = (cause: unknown = new Error('boom')): void =>
    reportPollerFailure(logger, backoff, WorkerPollerNames.OUTBOX, cause, nowMs);

  beforeEach(() => {
    nowMs = 0;
    backoff = new PollerBackoff(1_000, 60_000, () => nowMs);
    error = jest.spyOn(logger, 'error').mockImplementation();
    warn = jest.spyOn(logger, 'warn').mockImplementation();
    log = jest.spyOn(logger, 'log').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('logs the 1st failure as error, the 10th and 20th as warn, and nothing in between', () => {
    for (let index = 0; index < 21; index += 1) {
      fail();
    }

    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'WORKER_POLLER_FAILING', consecutiveFailures: 1 }),
    );
    expect(warn.mock.calls.map(([payload]: [{ consecutiveFailures: number }]) => payload.consecutiveFailures)).toEqual([
      10, 20,
    ]);
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ event: 'WORKER_POLLER_FAILING', poller: 'outbox' }));
  });

  it('includes a safe errorCode and never the message, stack, query or parameters', () => {
    fail(
      Object.assign(new Error('password authentication failed for user "danfy"'), {
        query: 'SELECT * FROM users',
        parameters: ['secret'],
        driverError: { code: '28P01' },
      }),
    );

    expect(error).toHaveBeenCalledWith({
      event: 'WORKER_POLLER_FAILING',
      poller: 'outbox',
      consecutiveFailures: 1,
      nextAttemptInMs: 2_000,
      errorName: 'Error',
      errorCode: '28P01',
    });
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/danfy|SELECT|secret/);
  });

  it('logs a single RECOVERED on the first success after the streak', () => {
    fail();
    fail();

    reportPollerSuccess(logger, backoff, WorkerPollerNames.OUTBOX);
    reportPollerSuccess(logger, backoff, WorkerPollerNames.OUTBOX);

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith({
      event: 'WORKER_POLLER_RECOVERED',
      poller: 'outbox',
      previousConsecutiveFailures: 2,
    });
  });
});
