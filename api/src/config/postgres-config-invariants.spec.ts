import { getPostgresTimeoutInvariantError } from './config.module';

describe('getPostgresTimeoutInvariantError', () => {
  it.each([
    ['api with every default', { PROCESS_ROLE: 'api' }],
    ['worker with every default', { PROCESS_ROLE: 'worker' }],
    ['absent role (api profile)', {}],
    ['only statement set (query derives +5000)', { PROCESS_ROLE: 'api', POSTGRES_STATEMENT_TIMEOUT_MS: 8_000 }],
    ['query above the api default statement', { PROCESS_ROLE: 'api', POSTGRES_QUERY_TIMEOUT_MS: 30_001 }],
    ['query between api and worker defaults on the api', { PROCESS_ROLE: 'api', POSTGRES_QUERY_TIMEOUT_MS: 45_000 }],
    [
      'both set with query above statement',
      { PROCESS_ROLE: 'worker', POSTGRES_STATEMENT_TIMEOUT_MS: 1_000, POSTGRES_QUERY_TIMEOUT_MS: 1_001 },
    ],
  ])('accepts %s', (_label, config) => {
    expect(getPostgresTimeoutInvariantError(config)).toBeNull();
  });

  it.each([
    ['only query below the api default statement', { PROCESS_ROLE: 'api', POSTGRES_QUERY_TIMEOUT_MS: 10_000 }],
    ['only query equal to the api default statement', { PROCESS_ROLE: 'api', POSTGRES_QUERY_TIMEOUT_MS: 30_000 }],
    ['only query below the worker default statement', { PROCESS_ROLE: 'worker', POSTGRES_QUERY_TIMEOUT_MS: 45_000 }],
    [
      'both set with query equal to statement',
      { PROCESS_ROLE: 'api', POSTGRES_STATEMENT_TIMEOUT_MS: 5_000, POSTGRES_QUERY_TIMEOUT_MS: 5_000 },
    ],
    [
      'both set with query below statement',
      { PROCESS_ROLE: 'worker', POSTGRES_STATEMENT_TIMEOUT_MS: 9_000, POSTGRES_QUERY_TIMEOUT_MS: 3_000 },
    ],
    ['absent role treated as api', { POSTGRES_QUERY_TIMEOUT_MS: 10_000 }],
  ])('rejects %s', (_label, config) => {
    expect(getPostgresTimeoutInvariantError(config)).toContain('POSTGRES_QUERY_TIMEOUT_MS');
  });
});
