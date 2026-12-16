---
area: platform
feature: database-availability
type: spec-design
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/36
related:
  - ./requirements.md
  - ./decisions.md
  - ./tasks.md
---

# Design - Indisponibilidade De Dependências Detectada, Rápida E Silenciosa

## Visão Geral

```mermaid
flowchart TB
  subgraph VM["VM de produção"]
    PG[(PostgreSQL)]
    RC[(Redis cache)]
    RB[(Redis BullMQ)]
    subgraph W["Worker"]
      MON["DependencyHealthMonitor\n(sonda a cada 15 s, histerese)"]
      POL["Pollers: outbox, reconciliadores\n(pulam ciclo se postgres DOWN/RECUPERANDO + backoff)"]
    end
    subgraph A["API"]
      POOL["Pool pg com timeouts\n(5 s conexão, 30 s statement)"]
      FIL["AppExceptionFilter\n→ 503 DATABASE_UNAVAILABLE, sem alerta"]
      RDY["/health/readiness\n(cache 5 s, corpo mínimo)"]
    end
    CRON["cron 1 min (danfy-infra)"]
  end
  MON -->|SELECT 1 / PING| PG & RC & RB
  POL --> PG
  POOL --> PG
  MON -->|CRITICAL na queda / RESOLVED na volta| TG[Telegram: grupo Danfy · Produção]
  CRON -->|readiness 127.0.0.1 + worker healthy| RDY
  CRON -->|ping se ok| HC[Healthchecks.io]
  HC -->|silêncio = alerta| TG
```

## 1. Pool E Boot

| Camada | Arquivo | Mudança |
|---|---|---|
| Config | `api/src/config/database.config.ts` (+ schema Joi) | novas variáveis com padrões por `PROCESS_ROLE` |
| Infra | `api/src/database/postgres/postgres.module.ts` | `extra` do driver e `retryAttempts`/`retryDelay` |
| Bootstrap | `api/src/main.ts`, `api/src/worker.ts` | `catch` → log `BOOTSTRAP_FAILED` → `process.exit(1)` |

Opções passadas ao TypeORM:

```ts
{
  retryAttempts: POSTGRES_CONNECT_RETRY_ATTEMPTS,      // 10
  retryDelay: POSTGRES_CONNECT_RETRY_DELAY_MS,         // 3000
  extra: {
    max: POSTGRES_POOL_MAX,                            // 10
    connectionTimeoutMillis: POSTGRES_CONNECTION_TIMEOUT_MS, // 5000
    idleTimeoutMillis: POSTGRES_IDLE_TIMEOUT_MS,       // 10000
    statement_timeout: POSTGRES_STATEMENT_TIMEOUT_MS,  // api 30000 / worker 60000
    query_timeout: POSTGRES_QUERY_TIMEOUT_MS,          // statement + 5000
    keepAlive: true,
    application_name: 'danfy-api' | 'danfy-worker',
  },
}
```

`data-source.ts` (CLI de migrations) não usa `createPostgresOptions` e continua
sem esses limites (RB-06).

## 2. API: 503 Para Banco Indisponível

- Classificador puro `isDatabaseUnavailableError(error): boolean` em
  `api/src/shared/infrastructure/database/` (ou local equivalente de
  infraestrutura compartilhada), cobrindo a RA-02 e lendo `error.code`,
  `error.driverError.code`, `error.cause` e mensagens conhecidas do `pg`.
- `AppExceptionFilter`: antes do fallback `500`, se o classificador reconhece o
  erro → `503`, `code: 'DATABASE_UNAVAILABLE'`, mensagem fixa
  `'Service temporarily unavailable.'`, `Retry-After: 5`, `details: null`. Como o
  status não é `500`, o bloco de log/alerta não executa. Código centralizado e
  registrado em `ERROR_STATUS_BY_CODE`/catálogo.

## 3. Worker: Monitor De Dependências (B)

Componente `DependencyHealthMonitor` (provider do worker, `onModuleInit` /
`onModuleDestroy`), com sondas injetáveis por dependência e relógio/intervalo
configuráveis para teste.

```mermaid
stateDiagram-v2
  [*] --> UP
  UP --> SUSPEITO: 1ª falha (sonda > 2 s ou recusada)
  SUSPEITO --> UP: sucesso
  SUSPEITO --> DOWN: 3 falhas seguidas → 1 log + 1 alerta CRITICAL
  DOWN --> RECUPERANDO: 1º sucesso
  RECUPERANDO --> DOWN: falha
  RECUPERANDO --> UP: 2 sucessos seguidos → 1 log + 1 alerta RESOLVED
```

- Estado inicial `UP` (o boot já garantiu conexão).
- Sonda PostgreSQL: `DataSource.query('SELECT 1')` com `Promise.race` contra o
  limite da sonda. Sonda Redis: `PING` nos clientes de cache e do BullMQ.
- Uma sonda por dependência por ciclo; um ciclo não começa antes do anterior
  terminar (sem sobreposição).
- Alertas via `OperationalAlertService.notify` com
  `OperationalAlertKeys.dependency(dep)`; severidades `CRITICAL` e `RESOLVED`.
- Logs `ObservabilityLogEvents.DEPENDENCY_UNAVAILABLE` (`warn`/`error`) e
  `DEPENDENCY_RECOVERED` (`info`) com `{ dependency, consecutiveFailures }`, sem
  mensagem bruta do driver.
- Porta de leitura `isAvailable(dependency): boolean` para os pollers
  (`DEPENDENCY_AVAILABILITY` em `api/src/shared/resilience/`): `true` em UP e
  SUSPEITO, `false` em DOWN e RECUPERANDO.
- Constantes em `api/src/shared/observability/constants/observability.constants.ts`
  (`MonitoredDependencies`, `OperationalAlertKeys.dependency`).

## 4. Worker: Backoff Dos Pollers (D)

```mermaid
flowchart LR
  T[timer do poller] --> Q{"monitor: postgres UP?"}
  Q -- não --> S[pula o ciclo, sem log]
  Q -- sim --> B{"agora >= próxima tentativa?"}
  B -- não --> S
  B -- sim --> R[executa o ciclo]
  R -- sucesso --> Z["atraso volta ao normal\n(log WORKER_POLLER_RECOVERED se vinha falhando)"]
  R -- erro --> X["atraso dobra até 60 s\n(log WORKER_POLLER_FAILING na 1ª falha e STILL_FAILING a cada 10 falhas)"]
```

- Utilitário compartilhado `PollerBackoff` (estado puro: falhas seguidas, próxima
  tentativa, transições) usado pelo outbox, `EmailMessageEnqueueReconciler` e
  `AssetReconcilerService`.
- O `setInterval` continua no intervalo normal; o ciclo verifica gate do monitor e
  do backoff antes de trabalhar.
- `WorkerHeartbeatService` (Redis) aplica só o log por transição.

## 5. Readiness (#178)

- `HealthController.readiness` delega para um serviço que monta
  `ReadinessResponseDto` (`object: 'health.readiness'`, centralizado em
  `RESPONSE_OBJECT_TYPES`) a partir das verificações de PostgreSQL (`SELECT 1`,
  1 s), Redis (`PING`, 1 s) e heap.
- Cache em memória por `HEALTH_READINESS_CACHE_TTL_MS` e promessa única em voo.
- `status: 'error'` → `503` com o mesmo corpo. Sem mensagens dos indicadores.
- Rota continua `@IsPublic()` e `@SkipThrottle()` (o CD valida a readiness pública
  e o heartbeat chama a cada minuto); o custo fica limitado pelo cache.
- `AppExceptionFilter`: `body.error` só é usado quando é `string`; senão o código
  vem do status HTTP. `ServiceUnavailableException` → `503 SERVICE_UNAVAILABLE`.

## Configuração

| Variável | Processo | Padrão |
|---|---|---|
| `POSTGRES_POOL_MAX` | ambos | 10 |
| `POSTGRES_CONNECTION_TIMEOUT_MS` | ambos | 5000 |
| `POSTGRES_IDLE_TIMEOUT_MS` | ambos | 10000 |
| `POSTGRES_STATEMENT_TIMEOUT_MS` | ambos | API 30000 / worker 60000 |
| `POSTGRES_QUERY_TIMEOUT_MS` | ambos | statement + 5000 |
| `POSTGRES_CONNECT_RETRY_ATTEMPTS` | ambos | 10 |
| `POSTGRES_CONNECT_RETRY_DELAY_MS` | ambos | 3000 |
| `DEPENDENCY_MONITOR_INTERVAL_MS` | worker | 15000 |
| `DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS` | worker | 2000 |
| `DEPENDENCY_MONITOR_FAILURE_THRESHOLD` | worker | 3 |
| `DEPENDENCY_MONITOR_RECOVERY_THRESHOLD` | worker | 2 |
| `WORKER_POLLER_BACKOFF_MAX_MS` | worker | 60000 |
| `HEALTH_READINESS_CACHE_TTL_MS` | API | 5000 |

Todas opcionais, validadas no Joi, lidas só via `ConfigService`.

## Testes

- Unit: classificador (cada código/mensagem, `57014` fora), filtro (`503` sem
  alerta, corpo do Terminus), máquina de estados do monitor (limiares,
  oscilação, um alerta por transição), `PollerBackoff`, readiness (cache, chamada
  única, corpo sem detalhes), opções do pool por `PROCESS_ROLE`.
- Integração (Testcontainers + Toxiproxy, padrão de
  `worker-health-recovery.integration-spec.ts`): queda e volta do PostgreSQL com
  `503` rápido na API, um alerta por transição no worker, outbox sem perda nem
  duplicação; boot sem banco encerra com código 1.

## Documentação

- `docs/platform/observability/reference/tooling.md` (novo): inventário de toda
  ferramenta interna e externa.
- `docs/platform/observability/`: fluxogramas deste design, alertas
  `worker:dependency:*`, logs novos, runbook curto de "dependência fora".
- `docs/deploy.md` §7 (readiness), `docs/configuration.md`, `.env.exemple`,
  `docs/security/README.md` (readiness pública com cache e corpo mínimo),
  catálogo de erros (`DATABASE_UNAVAILABLE`, `SERVICE_UNAVAILABLE`),
  `docs/platform/workers/` (backoff dos pollers).
