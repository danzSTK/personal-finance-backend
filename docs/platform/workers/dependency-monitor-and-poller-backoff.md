---
area: platform
type: flow
status: current
last_reviewed: 2026-12-15
related:
  - ./README.md
  - ./worker-operations.md
  - ../observability/flows/dependency-monitoring.md
  - ../observability/flows/runbook-dependency-down.md
  - ../observability/concepts/alerting-layers.md
  - ../../configuration.md
  - ../../specs/platform/database-availability/specs/design.md
---

# Monitor de Dependências e Backoff dos Pollers

O worker é o único processo que monitora ativamente PostgreSQL, Redis de cache e Redis do BullMQ e que aplica backoff aos pollers periódicos. A API não executa o monitor e não alerta por indisponibilidade do PostgreSQL (responde `503 DATABASE_UNAVAILABLE`); falhas de Redis na API não são classificadas e continuam `500` com alerta por rota.

## Monitor de Dependências (`DependencyHealthMonitor`)

- Roda **somente no worker** (`PROCESS_ROLE=worker`), iniciado em `onModuleInit` e parado em `onModuleDestroy`; não existe na API nem no health one-shot (`npm run health:worker`).
- Sonda a cada `DEPENDENCY_MONITOR_INTERVAL_MS` (15000): `SELECT 1` no PostgreSQL e `PING` nos clientes Redis de cache e do BullMQ, cada sonda limitada a `DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS` (2000). Um ciclo não começa antes de o anterior terminar.
- Histerese por dependência: `DEPENDENCY_MONITOR_FAILURE_THRESHOLD` (3) falhas seguidas → `DOWN`; `DEPENDENCY_MONITOR_RECOVERY_THRESHOLD` (2) sucessos seguidos → `UP`. Estado inicial `UP`.
- Cada transição gera exatamente um log (`DEPENDENCY_UNAVAILABLE` ou `DEPENDENCY_RECOVERED`) e um alerta (`CRITICAL` ou `RESOLVED`, `alertKey` `worker:dependency:{postgres|redis-cache|redis-bullmq}`). Ciclos sem transição não registram nada.
- Expõe a leitura `isAvailable(dependency)` para outros componentes do worker; é com ela que os pollers decidem pular o ciclo.

Diagrama da máquina de estados e fluxo completo em [Monitoramento de dependências](../observability/flows/dependency-monitoring.md). Atendimento ao alerta em [Runbook](../observability/flows/runbook-dependency-down.md).

## Pollers Com Gate e Backoff

Aplica-se aos pollers que dependem do PostgreSQL: dispatcher da outbox, reconciliador de e-mails (`EmailMessageEnqueueReconciler`) e reconciliador de assets (`AssetReconcilerService`). O `WorkerHeartbeatService` (Redis) usa apenas o log por transição.

```mermaid
flowchart LR
  T[timer do poller] -->   Q{"monitor: postgres UP?\n(DOWN ou RECUPERANDO = não)"}
  Q -- não --> S[pula o ciclo, sem log]
  Q -- sim --> B{"agora >= próxima tentativa?"}
  B -- não --> S
  B -- sim --> R[executa o ciclo]
  R -- sucesso --> Z["atraso volta ao normal\n(log WORKER_POLLER_RECOVERED se vinha falhando)"]
  R -- erro --> X["atraso dobra até 60 s\n(log WORKER_POLLER_FAILING na 1ª falha\ne a cada 10ª falha seguida)"]
```

Regras:

1. **Gate do monitor.** Com `postgres` `DOWN` ou `RECUPERANDO`, o ciclo é pulado **sem log**. Isso evita o `logger.error` por segundo do outbox enquanto o banco está fora.
2. **Backoff exponencial.** Falhas seguidas do poller dobram o atraso a partir do intervalo normal (ex.: `OUTBOX_POLL_INTERVAL_MS`), até `WORKER_POLLER_BACKOFF_MAX_MS` (60000). O `setInterval` continua no intervalo normal; o ciclo verifica o gate e a próxima tentativa antes de trabalhar.
3. **Log só na transição.** `WORKER_POLLER_FAILING` na primeira falha da sequência, com `errorName` e `errorCode` (somente SQLSTATE ou errno, nunca a mensagem do driver), e de novo a cada 10ª falha seguida da mesma sequência; `WORKER_POLLER_RECOVERED` uma única vez no primeiro sucesso depois dela. As demais falhas e os ciclos pulados não geram log.
4. **Sem mudança de garantias.** `FOR UPDATE SKIP LOCKED`, ownership por `locked_by`, leases e deduplicação do outbox permanecem; o backlog acumulado é processado depois da volta, sem evento perdido nem duplicado.

## Falhas

| Situação | Resultado |
| --- | --- |
| PostgreSQL `DOWN` | pollers pulam os ciclos; um `CRITICAL` do monitor; backlog preservado no banco |
| Falha isolada do poller com PostgreSQL `UP` | backoff; `WORKER_POLLER_FAILING` na 1ª falha e a cada 10ª seguida; sem alerta de dependência |
| Redis fora | o monitor alerta (`redis-cache` ou `redis-bullmq`); os pollers não pulam por Redis, apenas por PostgreSQL |
| Worker reiniciado | estado volta a `UP` e é reavaliado em 3 ciclos |
