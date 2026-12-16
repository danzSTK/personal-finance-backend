import { QueryFailedError } from 'typeorm';
import { isDatabaseUnavailableError } from './is-database-unavailable-error';

const withCode = (code: string, message = 'driver message'): Error => Object.assign(new Error(message), { code });

describe('isDatabaseUnavailableError', () => {
  it.each(['08000', '08001', '08003', '08004', '08006', '57P01', '57P02', '57P03', '53300'])(
    'classifies SQLSTATE %s as unavailable',
    code => {
      expect(isDatabaseUnavailableError(withCode(code))).toBe(true);
    },
  );

  it.each([
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'ENOTFOUND',
    'EAI_AGAIN',
    'EPIPE',
  ])('classifies the Node network error %s as unavailable', code => {
    expect(isDatabaseUnavailableError(withCode(code))).toBe(true);
  });

  it.each([
    'timeout exceeded when trying to connect',
    'Connection terminated unexpectedly',
    'Connection terminated',
    'Connection terminated due to connection timeout',
    'timeout expired',
    'Query read timeout',
    'Client has encountered a connection error and is not queryable',
  ])('classifies the pg/pg-pool message %p as unavailable', message => {
    expect(isDatabaseUnavailableError(new Error(message))).toBe(true);
  });

  describe('wrapping', () => {
    it('sees the driver error inside a TypeORM QueryFailedError', () => {
      const error = new QueryFailedError('SELECT 1', [], withCode('57P01', 'terminating connection'));

      expect(isDatabaseUnavailableError(error)).toBe(true);
    });

    it('sees a pg message carried only by the driver error', () => {
      const error = new QueryFailedError('SELECT 1', [], new Error('Connection terminated unexpectedly'));

      expect(isDatabaseUnavailableError(error)).toBe(true);
    });

    it('sees an unavailability error in Error.cause', () => {
      const error = new Error('Could not load user', { cause: withCode('ECONNREFUSED') });

      expect(isDatabaseUnavailableError(error)).toBe(true);
    });

    it('sees the code of an AggregateError raised by dual-stack connection attempts', () => {
      const error = new AggregateError([withCode('ECONNREFUSED'), withCode('ECONNREFUSED')], 'connect failed');

      expect(isDatabaseUnavailableError(error)).toBe(true);
    });

    it('terminates on cyclic cause chains', () => {
      const first: { cause?: unknown } = {};
      const second: { cause?: unknown } = { cause: first };
      first.cause = second;

      expect(isDatabaseUnavailableError(first)).toBe(false);
    });
  });

  describe('not unavailability', () => {
    it('keeps 57014 (statement_timeout) out, because it signals a slow query', () => {
      const error = new QueryFailedError(
        'SELECT pg_sleep(60)',
        [],
        withCode('57014', 'canceling statement due to statement timeout'),
      );

      expect(isDatabaseUnavailableError(error)).toBe(false);
    });

    it('keeps 57014 out even when a cause is classified as unavailable', () => {
      const error = Object.assign(new Error('slow'), { code: '57014', cause: withCode('ECONNRESET') });

      expect(isDatabaseUnavailableError(error)).toBe(false);
    });

    it('keeps ordinary constraint violations out', () => {
      const error = new QueryFailedError('INSERT', [], withCode('23505', 'duplicate key value'));

      expect(isDatabaseUnavailableError(error)).toBe(false);
    });

    it('keeps fetch()/undici network errors out', () => {
      const error = new TypeError('fetch failed', { cause: withCode('ENOTFOUND') });

      expect(isDatabaseUnavailableError(error)).toBe(false);
    });

    it('keeps AWS SDK / R2 network errors out', () => {
      const error = Object.assign(new Error('getaddrinfo ENOTFOUND'), {
        code: 'ENOTFOUND',
        $metadata: { attempts: 3 },
      });

      expect(isDatabaseUnavailableError(error)).toBe(false);
    });

    it('keeps ioredis socket errors out', () => {
      const error = Object.assign(new Error('connect ECONNREFUSED'), {
        code: 'ECONNREFUSED',
        stack:
          'Error: connect ECONNREFUSED\n    at Socket.<anonymous> (.../node_modules/ioredis/built/Redis.js:123:45)',
      });

      expect(isDatabaseUnavailableError(error)).toBe(false);
    });

    it.each([
      ['a generic error', new Error('boom')],
      ['a message that only mentions a known one', new Error('unexpected: Query read timeout')],
      ['a string', 'ECONNREFUSED'],
      ['null', null],
      ['undefined', undefined],
      ['a number code on a non Error', { code: 8006 }],
    ])('returns false for %s', (_label, error) => {
      expect(isDatabaseUnavailableError(error)).toBe(false);
    });
  });
});
