import { AppStatus } from '@/common/models/enums';
import appConfig from '@/config/app.config';
import databaseConfig from '@/config/database.config';
import { ENTITIES } from '@/config/entities';
import { ProcessRoles } from '@/common/models/constants/process-role.constants';
import { resolveDatabaseConfig } from '@/config/database.config';
import type { ConfigType } from '@nestjs/config';
import { createPostgresOptions } from './postgres.module';

describe('createPostgresOptions', () => {
  const baseEnv: NodeJS.ProcessEnv = {
    POSTGRES_HOST: 'postgres.internal',
    POSTGRES_PORT: '5432',
    POSTGRES_USER: 'danfy',
    POSTGRES_PASSWORD: 'secret',
    POSTGRES_DB: 'danfy_test',
  };
  const database: ConfigType<typeof databaseConfig> = resolveDatabaseConfig(baseEnv);
  const testApp = { nodeEnv: AppStatus.TEST } as ConfigType<typeof appConfig>;

  it('wires the shared entities without schema synchronization', () => {
    const options = createPostgresOptions(database, {
      nodeEnv: AppStatus.TEST,
    } as ConfigType<typeof appConfig>);

    expect(options).toEqual(
      expect.objectContaining({
        type: 'postgres',
        host: 'postgres.internal',
        database: 'danfy_test',
        entities: ENTITIES,
        synchronize: false,
        logging: true,
        ssl: false,
      }),
    );
  });

  it('limits production SQL logs to errors and enables PostgreSQL SSL', () => {
    const options = createPostgresOptions(database, {
      nodeEnv: AppStatus.PRODUCTION,
    } as ConfigType<typeof appConfig>);

    expect(options).toEqual(
      expect.objectContaining({
        logging: ['error'],
        ssl: { rejectUnauthorized: false },
      }),
    );
  });

  it('disables PostgreSQL SSL in production when POSTGRES_SSL is false', () => {
    const options = createPostgresOptions({ ...database, ssl: false }, {
      nodeEnv: AppStatus.PRODUCTION,
    } as ConfigType<typeof appConfig>);

    expect(options).toEqual(
      expect.objectContaining({
        logging: ['error'],
        ssl: false,
      }),
    );
  });

  it('enables PostgreSQL SSL outside production when POSTGRES_SSL is true', () => {
    const options = createPostgresOptions({ ...database, ssl: true }, {
      nodeEnv: AppStatus.TEST,
    } as ConfigType<typeof appConfig>);

    expect(options).toEqual(expect.objectContaining({ ssl: { rejectUnauthorized: false } }));
  });

  describe('pool and boot limits', () => {
    it('applies the API defaults: bounded waits, keepAlive and application name', () => {
      const options = createPostgresOptions(
        resolveDatabaseConfig({ ...baseEnv, PROCESS_ROLE: ProcessRoles.API }),
        testApp,
      );

      expect(options).toEqual(expect.objectContaining({ retryAttempts: 10, retryDelay: 3000 }));
      expect(options.extra).toEqual({
        max: 10,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 10000,
        statement_timeout: 30000,
        query_timeout: 35000,
        keepAlive: true,
        application_name: 'danfy-api',
      });
    });

    it('applies the worker defaults: longer statement timeout and worker application name', () => {
      const options = createPostgresOptions(
        resolveDatabaseConfig({ ...baseEnv, PROCESS_ROLE: ProcessRoles.WORKER }),
        testApp,
      );

      expect(options.extra).toEqual(
        expect.objectContaining({ statement_timeout: 60000, query_timeout: 65000, application_name: 'danfy-worker' }),
      );
    });

    it('defaults to the API profile when PROCESS_ROLE is absent', () => {
      const options = createPostgresOptions(resolveDatabaseConfig(baseEnv), testApp);

      expect(options.extra).toEqual(
        expect.objectContaining({ statement_timeout: 30000, application_name: 'danfy-api' }),
      );
    });

    it('honors every override and derives query_timeout from an overridden statement timeout', () => {
      const options = createPostgresOptions(
        resolveDatabaseConfig({
          ...baseEnv,
          PROCESS_ROLE: ProcessRoles.WORKER,
          POSTGRES_POOL_MAX: '3',
          POSTGRES_CONNECTION_TIMEOUT_MS: '1500',
          POSTGRES_IDLE_TIMEOUT_MS: '2500',
          POSTGRES_STATEMENT_TIMEOUT_MS: '8000',
          POSTGRES_CONNECT_RETRY_ATTEMPTS: '2',
          POSTGRES_CONNECT_RETRY_DELAY_MS: '100',
        }),
        testApp,
      );

      expect(options).toEqual(expect.objectContaining({ retryAttempts: 2, retryDelay: 100 }));
      expect(options.extra).toEqual({
        max: 3,
        connectionTimeoutMillis: 1500,
        idleTimeoutMillis: 2500,
        statement_timeout: 8000,
        query_timeout: 13000,
        keepAlive: true,
        application_name: 'danfy-worker',
      });
    });

    it('lets an explicit POSTGRES_QUERY_TIMEOUT_MS win over the derived value', () => {
      const options = createPostgresOptions(
        resolveDatabaseConfig({ ...baseEnv, POSTGRES_STATEMENT_TIMEOUT_MS: '8000', POSTGRES_QUERY_TIMEOUT_MS: '9000' }),
        testApp,
      );

      expect(options.extra).toEqual(expect.objectContaining({ statement_timeout: 8000, query_timeout: 9000 }));
    });
  });
});
