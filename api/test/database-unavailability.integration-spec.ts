import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import { StartedToxiProxyContainer, ToxiProxyContainer } from '@testcontainers/toxiproxy';
import { Network, StartedNetwork } from 'testcontainers';
import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ENTITIES } from '@/config/entities';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';
import type * as NestCore from '@nestjs/core';
import type * as ApiModuleExports from '@/app/api/api.module';
import type * as AlertModuleExports from '@/shared/observability/alerts/operational-alert.service';
import type { OperationalAlertService } from '@/shared/observability/alerts/operational-alert.service';

type TestProxy = {
  host: string;
  port: number;
  path: string;
};

type HttpServer = Parameters<typeof request>[0];

const POSTGRES_PROXY_PORT = 8666;
const BOOT_FAILURE_PROXY_PORT = 8667;
const MAX_FAST_FAILURE_MS = 6_000;
const AVAILABILITY_ROUTE = '/users/usernames/integration_probe/availability';
const READINESS_ROUTE = '/health/readiness';
const SMALL_HEAP_USED_BYTES = 50 * 1024 * 1024;

describe('Database unavailability after boot integration', () => {
  const redisPassword = 'integration-redis-password';
  const apiRoot = process.cwd();
  const originalEnv = process.env;

  let network: StartedNetwork;
  let postgres: StartedPostgreSqlContainer;
  let redis: StartedRedisContainer;
  let toxiproxy: StartedToxiProxyContainer;
  let postgresProxy: TestProxy;
  let bootFailureProxy: TestProxy;
  let verificationDataSource: DataSource;
  let app: INestApplication;
  let alertSpy: jest.SpyInstance;
  let loggerErrorSpy: jest.SpyInstance;
  let consoleSpies: jest.SpyInstance[];
  let memoryUsageSpy: jest.SpyInstance;

  const buildProcessEnv = (overrides: NodeJS.ProcessEnv): NodeJS.ProcessEnv => ({
    NODE_ENV: 'test',
    REDIS_HOST: redis.getHost(),
    REDIS_PORT: String(redis.getPort()),
    REDIS_PASSWORD: redisPassword,
    REDIS_TTL: '60',
    BULLMQ_REDIS_HOST: redis.getHost(),
    BULLMQ_REDIS_PORT: String(redis.getPort()),
    BULLMQ_REDIS_PASSWORD: redisPassword,
    BULLMQ_REDIS_DB: '1',
    BULLMQ_PREFIX: `danfy-db-unavailable-${Date.now()}`,
    POSTGRES_USER: postgres.getUsername(),
    POSTGRES_PASSWORD: postgres.getPassword(),
    POSTGRES_DB: postgres.getDatabase(),
    JWT_ACCESS_SECRET: 'integration-access-secret-at-least-32-characters',
    JWT_REFRESH_SECRET: 'integration-refresh-secret-at-least-32-characters',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
    GOOGLE_CLIENT_ID: 'integration-google-client',
    GOOGLE_CLIENT_SECRET: 'integration-google-secret',
    GOOGLE_CALLBACK_URL: 'http://localhost/auth/google/callback',
    GOOGLE_LINK_CALLBACK_URI: 'http://localhost/auth/providers/link/google/callback',
    CSRF_ALLOWED_ORIGINS: 'http://localhost:5173,http://localhost:3000',
    FRONTEND_URL: 'http://localhost:5173',
    APP_URL: 'http://localhost:3000',
    R2_ENDPOINT: 'https://integration.r2.example.com',
    R2_ACCOUNT_ID: 'integration-account',
    R2_ACCESS_KEY_ID: 'integration-access-key',
    R2_SECRET_ACCESS_KEY: 'integration-secret-key',
    R2_PUBLIC_BUCKET_NAME: 'integration-public',
    R2_PRIVATE_BUCKET_NAME: 'integration-private',
    R2_PUBLIC_BASE_URL: 'https://cdn.integration.example.com',
    MAIL_ENABLED: 'false',
    MAIL_PROVIDER: 'noop',
    MAIL_DEFAULT_FROM_EMAIL: 'no-reply@integration.example.com',
    SUPPORT_URL: 'https://integration.example.com/support',
    EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    ...overrides,
  });

  const server = (): HttpServer => app.getHttpServer() as HttpServer;

  beforeAll(async () => {
    // O heap do processo Jest cresce com as suítes anteriores e passaria do limite da readiness: isola o check de memória.
    const realMemoryUsage = process.memoryUsage;
    memoryUsageSpy = jest
      .spyOn(process, 'memoryUsage')
      .mockImplementation(() => ({ ...realMemoryUsage(), heapUsed: SMALL_HEAP_USED_BYTES }));
    consoleSpies = [
      jest.spyOn(console, 'log').mockImplementation(),
      jest.spyOn(console, 'error').mockImplementation(),
      jest.spyOn(console, 'warn').mockImplementation(),
    ];
    network = await new Network().start();
    [postgres, redis, toxiproxy] = await Promise.all([
      new PostgreSqlContainer('postgres:16-alpine')
        .withDatabase('danfy_integration')
        .withUsername('danfy')
        .withPassword('integration-postgres-password')
        .withNetwork(network)
        .withNetworkAliases('postgres')
        .start(),
      new RedisContainer('redis:7-alpine').withPassword(redisPassword).start(),
      new ToxiProxyContainer('ghcr.io/shopify/toxiproxy:2.12.0').withNetwork(network).start(),
    ]);

    [postgresProxy, bootFailureProxy] = await Promise.all([
      createProxy(toxiproxy, 'postgres-proxy', 'postgres:5432', POSTGRES_PROXY_PORT, true),
      createProxy(toxiproxy, 'postgres-boot-failure-proxy', 'postgres:5432', BOOT_FAILURE_PROXY_PORT, false),
    ]);

    verificationDataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      entities: ENTITIES,
      migrations: [join(apiRoot, 'src/database/migrations/*{.ts,.js}')],
      synchronize: false,
      logging: false,
    });
    await verificationDataSource.initialize();
    await verificationDataSource.runMigrations();

    process.env = {
      ...originalEnv,
      ...buildProcessEnv({
        PROCESS_ROLE: 'api',
        POSTGRES_HOST: postgresProxy.host,
        POSTGRES_PORT: String(postgresProxy.port),
        // Limites reduzidos para o cenário de socket pendurado caber em poucos segundos.
        POSTGRES_CONNECTION_TIMEOUT_MS: '2000',
        POSTGRES_STATEMENT_TIMEOUT_MS: '2000',
        POSTGRES_QUERY_TIMEOUT_MS: '3000',
        HEALTH_READINESS_CACHE_TTL_MS: '500',
      }),
    };

    // Carregados após o ambiente: o ConfigModule valida as variáveis ao ser importado.
    const { NestFactory } = jest.requireActual<typeof NestCore>('@nestjs/core');
    const { ApiModule } = jest.requireActual<typeof ApiModuleExports>('@/app/api/api.module');
    const { OperationalAlertService: AlertService } = jest.requireActual<typeof AlertModuleExports>(
      '@/shared/observability/alerts/operational-alert.service',
    );
    app = await NestFactory.create(ApiModule, { logger: false });
    await app.init();
    alertSpy = jest.spyOn(app.get<OperationalAlertService>(AlertService), 'notify');
  });

  afterAll(async () => {
    await app?.close();
    if (verificationDataSource?.isInitialized) {
      await verificationDataSource.destroy();
    }
    await Promise.all([toxiproxy?.stop(), postgres?.stop(), redis?.stop()]);
    await network?.stop();
    consoleSpies?.forEach(spy => spy.mockRestore());
    memoryUsageSpy?.mockRestore();
    process.env = originalEnv;
  });

  beforeEach(() => {
    alertSpy.mockClear();
    loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(async () => {
    loggerErrorSpy.mockRestore();
    await setProxyEnabled(postgresProxy, true);
    await removeAllToxics(postgresProxy);
  });

  const expectNoUnhandledExceptionNorAlert = (): void => {
    expect(alertSpy).not.toHaveBeenCalled();
    const loggedEvents = (loggerErrorSpy.mock.calls as unknown[][]).map(
      call => (call[0] as { event?: string } | undefined)?.event,
    );
    expect(loggedEvents).not.toContain(ObservabilityLogEvents.UNHANDLED_HTTP_EXCEPTION);
  };

  const waitForStatus = async (route: string, expectedStatus: number, timeoutMs = 15_000): Promise<void> => {
    const deadline = Date.now() + timeoutMs;
    let lastStatus = 0;
    while (Date.now() < deadline) {
      lastStatus = (await request(server()).get(route)).status;
      if (lastStatus === expectedStatus) {
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw new Error(`${route} did not reach ${expectedStatus} within ${timeoutMs}ms (last ${lastStatus}).`);
  };

  it('serves the database route and a healthy readiness while PostgreSQL is reachable', async () => {
    const availability = await request(server()).get(AVAILABILITY_ROUTE).expect(200);
    expect(availability.body).toEqual(expect.objectContaining({ username: 'integration_probe' }));

    const readiness = await request(server()).get(READINESS_ROUTE).expect(200);
    expect(readiness.body).toEqual({
      object: 'health.readiness',
      status: 'ok',
      checks: { postgres: 'up', redis: 'up', memory_heap: 'up' },
    });
  });

  it('answers 503 DATABASE_UNAVAILABLE quickly, without alert or UNHANDLED_HTTP_EXCEPTION, when PostgreSQL refuses connections, and recovers', async () => {
    await setProxyEnabled(postgresProxy, false);

    const startedAt = Date.now();
    const response = await request(server()).get(AVAILABILITY_ROUTE);
    const elapsedMs = Date.now() - startedAt;

    expect(response.status).toBe(503);
    expect(response.headers['retry-after']).toBe('5');
    expect(response.body).toEqual(
      expect.objectContaining({
        statusCode: 503,
        code: 'DATABASE_UNAVAILABLE',
        message: 'Service temporarily unavailable.',
        details: null,
      }),
    );
    expect(JSON.stringify(response.body)).not.toMatch(/ECONNREFUSED|ECONNRESET|127\.0\.0\.1|timeout/i);
    expect(elapsedMs).toBeLessThan(MAX_FAST_FAILURE_MS);

    await waitForStatus(READINESS_ROUTE, 503);
    const readiness = await request(server()).get(READINESS_ROUTE).expect(503);
    expect(readiness.body).toEqual({
      object: 'health.readiness',
      status: 'error',
      checks: { postgres: 'down', redis: 'up', memory_heap: 'up' },
    });
    expectNoUnhandledExceptionNorAlert();

    await setProxyEnabled(postgresProxy, true);

    await waitForStatus(AVAILABILITY_ROUTE, 200);
    await waitForStatus(READINESS_ROUTE, 200);
  });

  it('answers 503 DATABASE_UNAVAILABLE within the pool limits when the PostgreSQL socket hangs, and recovers', async () => {
    await addBlackhole(postgresProxy, 'upstream');
    await addBlackhole(postgresProxy, 'downstream');

    const startedAt = Date.now();
    const response = await request(server()).get(AVAILABILITY_ROUTE);
    const elapsedMs = Date.now() - startedAt;

    expect(response.status).toBe(503);
    expect(response.body).toEqual(expect.objectContaining({ code: 'DATABASE_UNAVAILABLE' }));
    expect(elapsedMs).toBeLessThan(MAX_FAST_FAILURE_MS);

    await waitForStatus(READINESS_ROUTE, 503);
    expectNoUnhandledExceptionNorAlert();

    await removeAllToxics(postgresProxy);

    await waitForStatus(AVAILABILITY_ROUTE, 200);
    await waitForStatus(READINESS_ROUTE, 200);
  });

  describe.each([
    ['api', 'dist/main.js'],
    ['worker', 'dist/worker.js'],
  ])('boot without PostgreSQL (%s)', (processRole, entrypoint) => {
    it('logs BOOTSTRAP_FAILED and exits with code 1 after the configured connection attempts', async () => {
      const result = await runEntrypoint(join(apiRoot, entrypoint), {
        PATH: process.env.PATH,
        ...buildProcessEnv({
          PROCESS_ROLE: processRole,
          POSTGRES_HOST: bootFailureProxy.host,
          POSTGRES_PORT: String(bootFailureProxy.port),
          POSTGRES_CONNECT_RETRY_ATTEMPTS: '2',
          POSTGRES_CONNECT_RETRY_DELAY_MS: '100',
          POSTGRES_CONNECTION_TIMEOUT_MS: '1000',
          LOG_LEVEL: 'info',
        }),
      });

      expect(result.exitCode).toBe(1);
      expect(result.output).toContain(ObservabilityLogEvents.BOOTSTRAP_FAILED);
      // A causa precisa ser a conexão recusada, não um erro de configuração.
      expect(result.output).toMatch(/ECONNREFUSED|Unable to connect to the database/);
      expect(result.output).not.toMatch(/ValidationError|must be (a|greater)|is required/);
      expect(result.output).not.toContain(postgres.getPassword());
    });
  });
});

const ENTRYPOINT_TIMEOUT_MS = 60_000;

const runEntrypoint = (
  entrypoint: string,
  env: NodeJS.ProcessEnv,
): Promise<{ exitCode: number | null; output: string }> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entrypoint], { cwd: process.cwd(), env });
    let output = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${entrypoint} did not exit within ${ENTRYPOINT_TIMEOUT_MS}ms.\n${output}`));
    }, ENTRYPOINT_TIMEOUT_MS);

    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', error => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', exitCode => {
      clearTimeout(timer);
      resolve({ exitCode, output });
    });
  });

const toxiproxyRequest = async (url: string, method: string, body?: unknown): Promise<void> => {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`Toxiproxy ${method} ${url} failed: ${response.status} ${await response.text()}`);
  }
};

const createProxy = async (
  toxiproxy: StartedToxiProxyContainer,
  name: string,
  upstream: string,
  listenPort: number,
  enabled: boolean,
): Promise<TestProxy> => {
  await toxiproxyRequest(`${toxiproxy.client.host}/proxies`, 'POST', {
    name,
    listen: `0.0.0.0:${listenPort}`,
    upstream,
    enabled,
  });

  return {
    host: toxiproxy.getHost(),
    port: toxiproxy.getMappedPort(listenPort),
    path: `${toxiproxy.client.host}/proxies/${name}`,
  };
};

const setProxyEnabled = (proxy: TestProxy, enabled: boolean): Promise<void> =>
  toxiproxyRequest(proxy.path, 'POST', { enabled });

/** Mantém a conexão aberta mas descarta todos os dados: o cliente só desiste pelos timeouts do pool. */
const addBlackhole = (proxy: TestProxy, stream: 'upstream' | 'downstream'): Promise<void> =>
  toxiproxyRequest(`${proxy.path}/toxics`, 'POST', {
    name: `blackhole-${stream}`,
    type: 'timeout',
    stream,
    toxicity: 1,
    attributes: { timeout: 0 },
  });

const removeAllToxics = async (proxy: TestProxy): Promise<void> => {
  const response = await fetch(`${proxy.path}/toxics`);
  const toxics = (await response.json()) as { name: string }[];
  await Promise.all(toxics.map(toxic => toxiproxyRequest(`${proxy.path}/toxics/${toxic.name}`, 'DELETE')));
};
