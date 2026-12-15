import { OutboxMessageStatus } from '@/common/models/enums';
import { createDependencyProbes } from '@/app/worker/operations/dependency-probes';
import { DependencyHealthMonitor } from '@/app/worker/operations/dependency-health-monitor.service';
import dependencyMonitorConfig from '@/config/dependency-monitor.config';
import type { ObservabilityConfig } from '@/config/observability.config';
import queueConfig from '@/config/queue.config';
import workerConfig from '@/config/worker.config';
import { RedisService } from '@/database/redis/redis.service';
import { EmailMessageOrmEntity } from '@/modules/notifications/infrastructure/persistence/email-message-orm.entity';
import { AppEventPublisher } from '@/shared/events';
import { BullmqOperationalRedisService } from '@/shared/jobs/bullmq-operational-redis.service';
import {
  FormattedOperationalAlert,
  ObservabilityLogEvents,
  OperationalAlertKeys,
  OperationalAlertService,
  OperationalAlertSeverities,
  PinoLogLevels,
  type IOperationalAlertNotifier,
} from '@/shared/observability';
import { MonitoredDependencies } from '@/shared/observability/constants/observability.constants';
import { EventRegistry } from '@/shared/outbox/event-registry';
import { OutboxMessageOrmEntity } from '@/shared/outbox/persistence/outbox-message-orm.entity';
import { OutboxMessageRepository } from '@/shared/outbox/persistence/outbox-message.repository';
import { OutboxProcessorService } from '@/shared/outbox/services/outbox-processor.service';
import { Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { EventEmitterReadinessWatcher } from '@nestjs/event-emitter';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import { StartedToxiProxyContainer, ToxiProxyContainer } from '@testcontainers/toxiproxy';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { Network, StartedNetwork } from 'testcontainers';
import { DataSource } from 'typeorm';

type TestProxy = {
  host: string;
  port: number;
  path: string;
};

type LoggedEvent = { level: 'error' | 'log' | 'warn'; payload: Record<string, unknown> };

const MONITOR_ENV = {
  DEPENDENCY_MONITOR_INTERVAL_MS: '200',
  DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS: '500',
  DEPENDENCY_MONITOR_FAILURE_THRESHOLD: '3',
  DEPENDENCY_MONITOR_RECOVERY_THRESHOLD: '2',
  OUTBOX_POLL_INTERVAL_MS: '100',
  OUTBOX_LEASE_MS: '2000',
  OUTBOX_LEASE_RENEW_INTERVAL_MS: '500',
  OUTBOX_BATCH_SIZE: '25',
  OUTBOX_CONCURRENCY: '5',
  WORKER_POLLER_BACKOFF_MAX_MS: '1000',
} as const;

describe('Worker dependency monitor integration', () => {
  const postgresPassword = 'integration-postgres-password';
  const redisPassword = 'integration-redis-password';
  const originalEnv = { ...process.env };

  let network: StartedNetwork;
  let postgres: StartedPostgreSqlContainer;
  let redisContainer: StartedRedisContainer;
  let toxiproxy: StartedToxiProxyContainer;
  let postgresProxy: TestProxy;
  let directDataSource: DataSource;
  let proxiedDataSource: DataSource;
  let cacheClient: Redis;
  let cacheRedis: RedisService;
  let bullmqRedis: BullmqOperationalRedisService;
  let monitor: DependencyHealthMonitor;
  let processor: OutboxProcessorService;
  let repository: OutboxMessageRepository;
  let claimReadyBatch: jest.SpyInstance;
  let consoleError: jest.SpyInstance;
  const alerts: FormattedOperationalAlert[] = [];
  const logged: LoggedEvent[] = [];
  const published: string[] = [];

  const eventsOf = (event: string): LoggedEvent[] => logged.filter(entry => entry.payload.event === event);

  beforeAll(async () => {
    Object.assign(process.env, MONITOR_ENV);
    consoleError = jest.spyOn(console, 'error').mockImplementation();
    for (const level of ['error', 'log', 'warn'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((message: unknown) => {
        if (typeof message === 'object' && message !== null) {
          logged.push({ level, payload: message as Record<string, unknown> });
        }
      });
    }

    network = await new Network().start();
    [postgres, redisContainer, toxiproxy] = await Promise.all([
      new PostgreSqlContainer('postgres:16-alpine')
        .withPassword(postgresPassword)
        .withNetwork(network)
        .withNetworkAliases('postgres')
        .start(),
      new RedisContainer('redis:7-alpine').withPassword(redisPassword).start(),
      new ToxiProxyContainer('ghcr.io/shopify/toxiproxy:2.12.0').withNetwork(network).start(),
    ]);
    postgresProxy = await createProxy(toxiproxy, 'postgres-proxy', 'postgres:5432', 8666);

    directDataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      entities: [OutboxMessageOrmEntity, EmailMessageOrmEntity],
      synchronize: true,
      logging: false,
    });
    await directDataSource.initialize();

    proxiedDataSource = new DataSource({
      type: 'postgres',
      host: postgresProxy.host,
      port: postgresProxy.port,
      username: postgres.getUsername(),
      password: postgres.getPassword(),
      database: postgres.getDatabase(),
      entities: [OutboxMessageOrmEntity, EmailMessageOrmEntity],
      extra: { max: 5, connectionTimeoutMillis: 500, statement_timeout: 2_000, query_timeout: 2_000 },
      logging: false,
    });
    await proxiedDataSource.initialize();

    cacheClient = new Redis({
      host: redisContainer.getHost(),
      port: redisContainer.getPort(),
      password: redisPassword,
      maxRetriesPerRequest: 1,
    });
    cacheClient.on('error', () => undefined);
    cacheRedis = new RedisService(cacheClient);
    bullmqRedis = new BullmqOperationalRedisService({
      redis: {
        host: redisContainer.getHost(),
        port: redisContainer.getPort(),
        password: redisPassword,
        db: 1,
      },
      prefix: 'danfy-monitor-integration',
    } as ConfigType<typeof queueConfig>);

    const notifier: IOperationalAlertNotifier = {
      send: async alert => {
        alerts.push(alert);
        await Promise.resolve();
      },
    };
    const alertService = new OperationalAlertService(
      notifier,
      {
        logLevel: PinoLogLevels.SILENT,
        nodeEnv: 'production',
        processRole: 'worker',
        telegram: { enabled: false, apiBaseUrl: 'https://api.telegram.org', timeoutMs: 4_000 },
        alerts: { cooldownSeconds: { critical: 900, warn: 1_800 } },
      } satisfies ObservabilityConfig,
      cacheRedis,
    );

    monitor = new DependencyHealthMonitor(
      createDependencyProbes(proxiedDataSource, cacheRedis, bullmqRedis),
      dependencyMonitorConfig(),
      alertService,
    );

    repository = new OutboxMessageRepository(proxiedDataSource.getRepository(OutboxMessageOrmEntity));
    claimReadyBatch = jest.spyOn(repository, 'claimReadyBatch');
    processor = new OutboxProcessorService(
      repository,
      {
        emitAsync: async (event: { aggregateId: string }) => {
          published.push(event.aggregateId);
          await Promise.resolve();
          return [];
        },
      } as unknown as AppEventPublisher,
      {
        rehydrate: (message: OutboxMessageOrmEntity) => ({ eventName: message.eventName, aggregateId: message.id }),
      } as unknown as EventRegistry,
      { waitUntilReady: async () => Promise.resolve() } as unknown as EventEmitterReadinessWatcher,
      workerConfig(),
      monitor,
    );
  });

  afterAll(async () => {
    monitor?.onModuleDestroy();
    await processor?.beforeApplicationShutdown();
    jest.restoreAllMocks();
    await Promise.allSettled([
      proxiedDataSource?.isInitialized ? proxiedDataSource.destroy() : undefined,
      directDataSource?.isInitialized ? directDataSource.destroy() : undefined,
      cacheRedis?.onApplicationShutdown(),
      bullmqRedis?.onApplicationShutdown(),
    ]);
    await Promise.all([toxiproxy?.stop(), postgres?.stop(), redisContainer?.stop()]);
    await network?.stop();
    consoleError?.mockRestore();
    for (const key of Object.keys(MONITOR_ENV)) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  const insertOutboxMessages = async (count: number): Promise<string[]> => {
    const repo = directDataSource.getRepository(OutboxMessageOrmEntity);
    const entities = await repo.save(
      Array.from({ length: count }, (_, index) =>
        repo.create({
          eventName: 'integration.event',
          eventVersion: 1,
          aggregateType: 'IntegrationAggregate',
          aggregateId: randomUUID(),
          deduplicationKey: `integration:${randomUUID()}:${index}`,
          payload: { index },
          metadata: {},
          status: OutboxMessageStatus.PENDING,
          maxAttempts: 10,
          occurredAt: new Date(),
        }),
      ),
    );
    return entities.map(entity => entity.id);
  };

  const countByStatus = async (status: OutboxMessageStatus): Promise<number> =>
    await directDataSource.getRepository(OutboxMessageOrmEntity).countBy({ status });

  it('alerts once per postgres transition and publishes outbox events exactly once after recovery', async () => {
    monitor.onModuleInit();
    await processor.start();

    const beforeOutage = await insertOutboxMessages(5);
    await waitFor(() => beforeOutage.every(id => published.includes(id)));
    // O outbox é at-least-once: só corta o banco depois que o estado PUBLISHED foi persistido,
    // senão um markPublished interrompido faria a mensagem ser reivindicada de novo (comportamento esperado).
    await waitForAsync(async () => (await countByStatus(OutboxMessageStatus.PUBLISHED)) === beforeOutage.length);
    expect(monitor.isAvailable(MonitoredDependencies.POSTGRES)).toBe(true);

    const outage = await addConnectionReset(postgresProxy, 'postgres-outage');
    let duringOutage: string[] = [];
    try {
      duringOutage = await insertOutboxMessages(5);

      await waitFor(() => !monitor.isAvailable(MonitoredDependencies.POSTGRES));
      await waitFor(() => alerts.length === 1);

      // Com o banco DOWN o poller pula o ciclo: nenhuma nova tentativa de claim e nenhuma publicação.
      const claimsWhileDown = claimReadyBatch.mock.calls.length;
      await sleep(600);
      expect(claimReadyBatch.mock.calls.length).toBe(claimsWhileDown);
      expect(duringOutage.some(id => published.includes(id))).toBe(false);
      expect(monitor.isAvailable(MonitoredDependencies.REDIS_CACHE)).toBe(true);
      expect(monitor.isAvailable(MonitoredDependencies.REDIS_BULLMQ)).toBe(true);
    } finally {
      await outage.remove();
    }

    await waitFor(() => monitor.isAvailable(MonitoredDependencies.POSTGRES));
    await waitFor(() => alerts.length === 2);
    await waitFor(() => duringOutage.every(id => published.includes(id)));
    // Garante que nenhum ciclo extra publique de novo depois da recuperação.
    await sleep(500);

    const postgresAlertKey = OperationalAlertKeys.dependency(MonitoredDependencies.POSTGRES);
    expect(alerts.map(alert => [alert.alertKey, alert.severity, alert.event])).toEqual([
      [postgresAlertKey, OperationalAlertSeverities.CRITICAL, ObservabilityLogEvents.DEPENDENCY_UNAVAILABLE],
      [postgresAlertKey, OperationalAlertSeverities.RESOLVED, ObservabilityLogEvents.DEPENDENCY_RECOVERED],
    ]);

    const unavailable = eventsOf(ObservabilityLogEvents.DEPENDENCY_UNAVAILABLE);
    const recovered = eventsOf(ObservabilityLogEvents.DEPENDENCY_RECOVERED);
    expect(unavailable).toHaveLength(1);
    expect(unavailable[0].payload).toMatchObject({ dependency: MonitoredDependencies.POSTGRES });
    expect(recovered).toHaveLength(1);
    expect(recovered[0].payload).toMatchObject({ dependency: MonitoredDependencies.POSTGRES });

    const expectedIds = [...beforeOutage, ...duringOutage];
    expect([...published].sort()).toEqual([...expectedIds].sort());
    const rows = await directDataSource
      .getRepository(OutboxMessageOrmEntity)
      .find({ select: { id: true, status: true } });
    expect(rows).toHaveLength(expectedIds.length);
    expect(rows.every(row => row.status === OutboxMessageStatus.PUBLISHED)).toBe(true);

    // Backoff: no máximo uma falha anunciada por sequência, sem repetir o log a cada ciclo.
    expect(eventsOf(ObservabilityLogEvents.WORKER_POLLER_FAILING).length).toBeLessThanOrEqual(1);
    expect(JSON.stringify(logged)).not.toContain(postgresPassword);
  });
});

const sleep = async (ms: number): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, ms));
};

const waitFor = async (predicate: () => boolean, timeoutMs = 30_000): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) {
      return;
    }
    await sleep(50);
  }
  throw new Error(`Condition was not met within ${timeoutMs}ms.`);
};

const waitForAsync = async (predicate: () => Promise<boolean>, timeoutMs = 30_000): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) {
      return;
    }
    await sleep(50);
  }
  throw new Error(`Condition was not met within ${timeoutMs}ms.`);
};

const createProxy = async (
  toxiproxy: StartedToxiProxyContainer,
  name: string,
  upstream: string,
  listenPort: number,
): Promise<TestProxy> => {
  const response = await fetch(`${toxiproxy.client.host}/proxies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, listen: `0.0.0.0:${listenPort}`, upstream, enabled: true }),
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Toxiproxy could not create ${name}: ${response.status} ${body}`);
  }

  return {
    host: toxiproxy.getHost(),
    port: toxiproxy.getMappedPort(listenPort),
    path: `${toxiproxy.client.host}/proxies/${name}`,
  };
};

const addConnectionReset = async (proxy: TestProxy, name: string): Promise<{ remove: () => Promise<void> }> => {
  const path = `${proxy.path}/toxics`;
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      attributes: { timeout: 100 },
      name,
      stream: 'upstream',
      toxicity: 1,
      type: 'timeout',
    }),
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Toxiproxy rejected ${name}: ${response.status} ${body}`);
  }

  return {
    remove: async (): Promise<void> => {
      const removeResponse = await fetch(`${path}/${name}`, { method: 'DELETE' });
      if (!removeResponse.ok) {
        throw new Error(`Toxiproxy could not remove ${name}: ${removeResponse.status}`);
      }
    },
  };
};
