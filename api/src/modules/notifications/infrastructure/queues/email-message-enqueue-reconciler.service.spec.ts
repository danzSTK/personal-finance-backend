import { WorkerConfig } from '@/config/worker.config';
import { EmailJobQueueProducer } from '@/modules/notifications/application/queues/email-job-queue-producer.port';
import { IEmailMessageRepository } from '@/modules/notifications/domain/repositories/email-message.repository.interface';
import type { IDependencyAvailability } from '@/shared/resilience/dependency-availability.port';
import { Logger } from '@nestjs/common';
import { EmailMessageEnqueueReconciler } from './email-message-enqueue-reconciler.service';

describe('EmailMessageEnqueueReconciler', () => {
  const config = {
    emailReconciliation: {
      intervalMs: 30_000,
      batchSize: 100,
      staleAfterMs: 30_000,
    },
    pollerBackoffMaxMs: 60_000,
  } as WorkerConfig;

  let findReenqueuableBefore: jest.MockedFunction<IEmailMessageRepository['findReenqueuableBefore']>;
  let enqueueEmailMessage: jest.MockedFunction<EmailJobQueueProducer['enqueueEmailMessage']>;
  let isAvailable: jest.Mock;
  let reconciler: EmailMessageEnqueueReconciler;

  beforeEach(() => {
    jest.clearAllMocks();
    findReenqueuableBefore = jest.fn();
    enqueueEmailMessage = jest.fn();
    isAvailable = jest.fn().mockReturnValue(true);
    reconciler = new EmailMessageEnqueueReconciler(
      { findReenqueuableBefore } as unknown as IEmailMessageRepository,
      { enqueueEmailMessage } as EmailJobQueueProducer,
      config,
      { isAvailable } as IDependencyAvailability,
    );
  });

  it('reenqueues every stale retryable message by persisted id', async () => {
    findReenqueuableBefore.mockResolvedValue([{ id: 'email-1' }, { id: 'email-2' }]);

    await reconciler.reconcile();

    expect(findReenqueuableBefore).toHaveBeenCalledWith(expect.any(Date), 100);
    expect(enqueueEmailMessage).toHaveBeenNthCalledWith(1, 'email-1');
    expect(enqueueEmailMessage).toHaveBeenNthCalledWith(2, 'email-2');
  });

  it('continues reconciling the batch when one enqueue fails', async () => {
    findReenqueuableBefore.mockResolvedValue([{ id: 'email-1' }, { id: 'email-2' }]);
    enqueueEmailMessage.mockRejectedValueOnce(new Error('redis unavailable'));

    await reconciler.reconcile();

    expect(enqueueEmailMessage).toHaveBeenCalledTimes(2);
  });

  it('handles a failure while loading the reconciliation batch', async () => {
    const error = new Error('postgres unavailable');
    const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    findReenqueuableBefore.mockRejectedValue(error);

    await expect(reconciler.reconcile()).resolves.toBeUndefined();

    expect(enqueueEmailMessage).not.toHaveBeenCalled();
    expect(loggerError).toHaveBeenCalledWith({
      event: 'WORKER_POLLER_FAILING',
      poller: 'email-reconciler',
      consecutiveFailures: 1,
      nextAttemptInMs: 60_000,
      errorName: 'Error',
    });
  });

  it('stops processing remaining messages in the batch when draining starts', async () => {
    findReenqueuableBefore.mockResolvedValue([{ id: 'email-1' }, { id: 'email-2' }]);
    enqueueEmailMessage.mockImplementationOnce(() => {
      reconciler.beforeApplicationShutdown();
      return Promise.resolve();
    });

    await reconciler.reconcile();

    expect(enqueueEmailMessage).toHaveBeenCalledTimes(1);
    expect(enqueueEmailMessage).toHaveBeenCalledWith('email-1');
  });

  it('skips the cycle silently while PostgreSQL is unavailable', async () => {
    const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    isAvailable.mockReturnValue(false);

    await reconciler.reconcile();

    expect(isAvailable).toHaveBeenCalledWith('postgres');
    expect(findReenqueuableBefore).not.toHaveBeenCalled();
    expect(loggerError).not.toHaveBeenCalled();
  });

  describe('backoff', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('waits before retrying after a failure and logs the failure and the recovery once', async () => {
      jest.useFakeTimers();
      const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const loggerLog = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      findReenqueuableBefore.mockRejectedValueOnce(new Error('postgres unavailable')).mockResolvedValue([]);

      await reconciler.reconcile();
      await reconciler.reconcile();
      expect(findReenqueuableBefore).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(60_000);
      await reconciler.reconcile();
      await reconciler.reconcile();

      expect(findReenqueuableBefore).toHaveBeenCalledTimes(3);
      expect(loggerError).toHaveBeenCalledTimes(1);
      expect(loggerLog).toHaveBeenCalledTimes(1);
      expect(loggerLog).toHaveBeenCalledWith({
        event: 'WORKER_POLLER_RECOVERED',
        poller: 'email-reconciler',
        previousConsecutiveFailures: 1,
      });
    });
  });
});
