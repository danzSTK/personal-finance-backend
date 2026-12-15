---
area: platform
type: flow
status: current
last_reviewed: 2026-12-15
related:
  - ../README.md
  - ../concepts/alerting-layers.md
  - ../concepts/metrics-and-alerts.md
  - ./runbook-dependency-down.md
  - ../reference/tooling.md
  - ../../workers/dependency-monitor-and-poller-backoff.md
  - ../../../configuration.md
  - ../../../errors/README.md
  - ../../../specs/platform/database-availability/specs/design.md
---

# Monitoramento de Dependências (Queda, Recuperação e Alertas)

Descreve como a plataforma detecta a indisponibilidade de PostgreSQL e Redis depois do boot, falha rápido, avisa uma vez na queda e uma vez na volta e não inunda logs nem o canal de alertas.

## Visão Geral

```mermaid
flowchart TB
  subgraph VM["VM de produção"]
    PG[(PostgreSQL)]
    RC[(Redis cache)]
    RB[(Redis BullMQ)]
    subgraph W["Worker"]
      MON["DependencyHealthMonitor\n(sonda a cada 15 s, histerese)"]
      POL["Pollers: outbox, reconciliadores\n(pulam ciclo se postgres DOWN ou RECUPERANDO + backoff)"]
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

## Passos Observáveis

1. **Boot.** O processo tenta conectar ao PostgreSQL `POSTGRES_CONNECT_RETRY_ATTEMPTS` vezes (padrão 10), com intervalo `POSTGRES_CONNECT_RETRY_DELAY_MS` (padrão 3000). Esgotadas as tentativas, registra `BOOTSTRAP_FAILED` (sem segredos) e encerra com código `1`; o orquestrador decide o reinício.
2. **API com banco fora.** Abrir ou obter conexão espera no máximo `POSTGRES_CONNECTION_TIMEOUT_MS` (padrão 5000). O erro é classificado como indisponibilidade e vira `503 DATABASE_UNAVAILABLE` com `Retry-After: 5`, sem log `UNHANDLED_HTTP_EXCEPTION` e sem alerta. Cada sessão tem `statement_timeout` (API 30000 ms, worker 60000 ms) e o cliente desiste após `POSTGRES_QUERY_TIMEOUT_MS` (statement + 5000 ms).
3. **Worker sonda.** Uma vez por ciclo, por dependência, com limite de `DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS` (padrão 2000): `SELECT 1` no PostgreSQL e `PING` nos dois Redis. Um ciclo só começa depois que o anterior termina.
4. **Transição.** A máquina de estados com histerese decide `DOWN` e `UP` (diagrama abaixo). Só a transição gera log e alerta; ciclos sem transição são silenciosos.
5. **Pollers.** Enquanto `postgres` está `DOWN` ou `RECUPERANDO`, outbox e reconciliadores pulam o ciclo sem log. Após falhas dos próprios pollers aplica-se backoff exponencial. Veja [Monitor de dependências e backoff](../../workers/dependency-monitor-and-poller-backoff.md).
6. **Readiness.** `GET /health/readiness` devolve `503` com corpo mínimo enquanto PostgreSQL ou Redis estiverem fora (cache de 5 s). O heartbeat externo deixa de pingar e o Healthchecks.io alerta após o _grace_.

## Máquina de Estados do Monitor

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

- Cada dependência tem sua própria máquina; os limiares são `DEPENDENCY_MONITOR_FAILURE_THRESHOLD` (3) e `DEPENDENCY_MONITOR_RECOVERY_THRESHOLD` (2), com sonda a cada `DEPENDENCY_MONITOR_INTERVAL_MS` (15000).
- Estado inicial `UP`: o boot já garantiu a conexão.
- Oscilação de 1 a 2 falhas seguidas não gera alerta nem log.
- Tempo típico até o alerta de queda: 3 ciclos de 15 s (cerca de 45 s) mais o tempo da sonda.
- Em `RECUPERANDO`, uma nova falha volta a `DOWN` **sem** novo alerta (o `CRITICAL` já foi emitido).

## Logs e Alertas

| Elemento | Valor | Quando |
| --- | --- | --- |
| Log `DEPENDENCY_UNAVAILABLE` | `{ dependency, consecutiveFailures }`, sem mensagem bruta do driver | uma vez, na transição para `DOWN` |
| Log `DEPENDENCY_RECOVERED` | `{ dependency, consecutiveSuccesses }` | uma vez, na volta para `UP` |
| Log `WORKER_POLLER_FAILING` | identifica o poller; `{ errorName, errorCode }` (somente SQLSTATE/errno, sem mensagem do driver) | primeira falha de uma sequência de falhas do poller e a cada 10ª falha seguida da mesma sequência |
| Log `WORKER_POLLER_RECOVERED` | identifica o poller | uma vez, no primeiro sucesso depois dessa sequência |
| Log `BOOTSTRAP_FAILED` | sem segredos | falha de boot (API ou worker), seguida de `process.exit(1)` |
| Alerta `CRITICAL` | `alertKey` `worker:dependency:postgres`, `worker:dependency:redis-cache` ou `worker:dependency:redis-bullmq` | transição para `DOWN` |
| Alerta `RESOLVED` | mesma `alertKey` | transição para `UP`; limpa o cooldown da chave |

Os eventos de log ficam em `ObservabilityLogEvents` e as dependências em `MonitoredDependencies` (`api/src/shared/observability/constants/observability.constants.ts`); a chave do alerta vem de `OperationalAlertKeys.dependency(dep)`. Logs e alertas seguem Zero-PII: nenhum endereço, porta, credencial ou mensagem de driver.

## Falhas e Idempotência

| Situação | Resultado |
| --- | --- |
| Telegram indisponível ao emitir o alerta | entrega `fire-and-forget`; só log `warn` `OPERATIONAL_ALERT_DELIVERY_FAILED`; o monitor segue |
| Redis de cache fora (cooldown) | `OperationalAlertService` usa o fallback em memória; o `CRITICAL` de `redis-cache` ainda é emitido uma vez |
| Worker reiniciado durante uma queda | o estado reinicia em `UP` e, se a dependência continua fora, o alerta é reemitido após 3 falhas (sujeito ao cooldown de `CRITICAL`) |
| Worker morto | nenhum alerta de dependência; o heartbeat externo detecta o worker `unhealthy` e o Healthchecks.io avisa |
| Consulta lenta (`57014`) | não é indisponibilidade: `500` com alerta por rota |
| Redis fora, visto pela API | limitação atual: não é classificado (ioredis `MaxRetriesPerRequestError`, `Connection is closed.`); a rota responde `500` com `UNHANDLED_HTTP_EXCEPTION` e `CRITICAL` por rota (cooldown por rota), além do alerta único do monitor |
| Outbox durante a queda | nenhum evento é perdido ou duplicado; `SKIP LOCKED`, leases e deduplicação permanecem |

## Itens Relacionados

- Quem alerta o quê: [Camadas de alerta](../concepts/alerting-layers.md).
- Atendimento ao alerta: [Runbook](./runbook-dependency-down.md).
- Variáveis: [Configuração](../../../configuration.md).
- Contrato dos erros HTTP: [`DATABASE_UNAVAILABLE`](../../../errors/README.md).
