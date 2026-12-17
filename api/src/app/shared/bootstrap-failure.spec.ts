import { ProcessRoles } from '@/common/models/constants/process-role.constants';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';
import { Logger } from '@nestjs/common';
import { failBootstrap } from './bootstrap-failure';

describe('failBootstrap', () => {
  let errorSpy: jest.SpyInstance;
  let exitSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(Logger, 'error').mockImplementation();
    jest.spyOn(Logger, 'flush').mockImplementation();
    exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('logs BOOTSTRAP_FAILED with only the error name and message, then exits with code 1', () => {
    const error = Object.assign(new Error('password authentication failed for user "danfy"'), {
      name: 'DatabaseError',
      stack: 'DatabaseError: secret stack frame',
      config: { password: 'super-secret' },
    });

    failBootstrap(error, ProcessRoles.API);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [payload, context] = errorSpy.mock.calls[0] as [Record<string, unknown>, string];
    expect(payload).toEqual({
      event: ObservabilityLogEvents.BOOTSTRAP_FAILED,
      processRole: 'api',
      error: { type: 'DatabaseError', message: 'password authentication failed for user "danfy"' },
    });
    expect(context).toBe('Bootstrap');
    expect(JSON.stringify(payload)).not.toContain('super-secret');
    expect(JSON.stringify(payload)).not.toContain('stack frame');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('records the worker role and tolerates non Error rejections', () => {
    failBootstrap('boom', ProcessRoles.WORKER);

    expect((errorSpy.mock.calls[0] as unknown[])[0]).toEqual({
      event: ObservabilityLogEvents.BOOTSTRAP_FAILED,
      processRole: 'worker',
      error: { type: 'UnknownError', message: 'boom' },
    });
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
