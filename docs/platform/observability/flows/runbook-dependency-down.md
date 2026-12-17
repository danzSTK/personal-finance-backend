---
area: platform
type: flow
status: current
last_reviewed: 2026-12-15
related:
  - ../README.md
  - ./dependency-monitoring.md
  - ../concepts/alerting-layers.md
  - ../reference/tooling.md
  - ../../workers/worker-operations.md
  - ../../../deploy.md
---

# Runbook: Alerta "Dependência Fora"

Primeiro atendimento ao alerta `CRITICAL` do Telegram com `alertKey` `worker:dependency:{postgres|redis-cache|redis-bullmq}`.

## O Que o Alerta Significa

O `DependencyHealthMonitor` do worker falhou **3 sondas seguidas** (intervalo de 15 s, limite de 2 s por sonda) na dependência indicada. Nesse estado:

- com PostgreSQL fora, a API responde `503 DATABASE_UNAVAILABLE` com `Retry-After: 5`, sem alerta próprio;
- com Redis fora (limitação atual), rotas da API que dependem dele respondem `500` (não `503`) e podem gerar alertas `CRITICAL` por rota (`api:http-500:*`) além do alerta único `worker:dependency:redis-*`; trate todos como o mesmo incidente;
- `GET /health/readiness` responde `503`; o heartbeat externo deixa de pingar o check `Danfy Prod Interno` e o Healthchecks.io avisa se durar mais que o _grace_ (3 min);
- com PostgreSQL fora, outbox e reconciliadores pulam o ciclo sem log; nada é perdido, o trabalho continua pendente no banco;
- com Redis do BullMQ fora, o enqueue e o consumo de filas ficam parados e retomam sozinhos na volta.

O monitor envia apenas **um** `CRITICAL` por queda; ele não repete enquanto a dependência estiver `DOWN`.

## Primeiros Checks na VM

Os comandos usam o projeto Compose `app`; se necessário, informe também `-f /opt/danfy/backend/compose.production.yml`.

```bash
# 1. Estado dos containers e do healthcheck
docker compose -p app ps

# 2. Saúde reportada pelo Docker de cada container
docker inspect --format '{{.Name}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' $(docker compose -p app ps -q)

# 3. PostgreSQL aceita conexão? (ajuste usuário e banco conforme o env de produção)
docker compose -p app exec postgres pg_isready

# 4. Readiness local (corpo mínimo: checks postgres, redis, memory_heap)
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/health/readiness
```

1. Confirme **qual** dependência caiu pelo `alertKey` do alerta e pelos checks `postgres`/`redis` do corpo da readiness.
2. Veja os logs pelo VictoriaLogs (em `127.0.0.1:9428`, somente local na VM), buscando os eventos `DEPENDENCY_UNAVAILABLE`, `DEPENDENCY_RECOVERED`, `WORKER_POLLER_FAILING` e `BOOTSTRAP_FAILED`, e filtrando por serviço (API e worker). Os logs nunca trazem mensagem do driver: a causa está nos logs do container da dependência (`docker compose -p app logs --tail=200 postgres`).
3. Causas comuns a verificar: container reiniciando ou `unhealthy`, disco cheio, falta de memória (OOM kill), conexões esgotadas (`max_connections`; `53300` é tratado como indisponibilidade), senha ou rede do Compose alterada.
4. Corrija a causa (reiniciar o serviço, liberar disco, restaurar a configuração). **Não** limpe Redis do BullMQ nem `outbox_messages`; veja [Worker operations](../../workers/worker-operations.md).

## Como É a Recuperação

- O monitor exige **2 sondas bem-sucedidas** seguidas (cerca de 30 s) e emite **um** log `DEPENDENCY_RECOVERED` e **um** alerta `RESOLVED` com a mesma `alertKey`. Nenhum reinício de processo é necessário.
- O pool do PostgreSQL abre conexões novas sozinho; a API volta a responder normalmente.
- A readiness volta a `200` em até o TTL do cache (5 s) e o heartbeat retoma os pings.
- Os pollers saem do backoff no primeiro ciclo bem-sucedido (log `WORKER_POLLER_RECOVERED` se vinham falhando) e processam o backlog acumulado sem perda nem duplicação.

## Se o Alerta Não Chegar ou Vier do Healthchecks.io

| Sinal | Interpretação | Ação |
| --- | --- | --- |
| Telegram `@HealthchecksBot` sobre `Danfy Prod Interno` sem alerta `worker:dependency:*` | worker morto, VM ou cron parados, ou readiness `503` por causa que o monitor não cobre | verifique `docker compose -p app ps` e o container do worker |
| Telegram `@HealthchecksBot` sobre `Danfy Prod Publico` | caminho externo quebrado (DNS, Cloudflare, TLS, nginx ou API) | teste `curl https://<domínio>/health/liveness` e o nginx da VM |
| `RESOLVED` sem ação prévia | oscilação absorvida pela histerese ou recuperação automática | revise os logs `DEPENDENCY_*` para a duração da queda |

Se o container do worker não sobe, o `BOOTSTRAP_FAILED` e o código de saída `1` aparecem nos logs do container; a causa costuma ser o próprio PostgreSQL inalcançável após as tentativas de boot.
