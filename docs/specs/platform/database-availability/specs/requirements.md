---
area: platform
feature: database-availability
type: spec-requirements
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/36
related:
  - https://github.com/danzSTK/personal-finance-backend/issues/178
  - ../../observability/specs/requirements.md
  - ../../../../platform/observability/README.md
  - ../../../../platform/observability/reference/tooling.md
  - ../../../../deploy.md
---

# Requirements - Indisponibilidade De Dependências Detectada, Rápida E Silenciosa

## Estado De Aprovação

Plano aprovado pelo responsável pelo produto em 2026-12-15. Cobre a issue #36
(detectar indisponibilidade do PostgreSQL após a inicialização) e a sub-issue
#178 (readiness com 503 estável e exposição reduzida).

## Objetivo

Quando PostgreSQL ou Redis caem depois do boot, a plataforma falha rápido com
`503`, avisa **uma vez** na queda e **uma vez** na volta, e não inunda logs nem o
canal de alertas. Quando o próprio processo ou a VM morrem, o aviso vem do
heartbeat externo (fora deste repositório).

## Contexto

- O pool do PostgreSQL não tem nenhum limite de espera: conexão nova ou
  requisição com o banco inalcançável espera até o TCP desistir (minutos).
- Erro de driver vira `500 INTERNAL_SERVER_ERROR` com alerta `CRITICAL` por rota;
  uma queda gera um alerta por rota a cada cooldown e nenhum diz "Postgres fora".
- O outbox consulta o banco a cada 1 s sem backoff: com o banco fora, ~3.600
  `logger.error` por hora. Os outros pollers repetem o padrão.
- `GET /health/readiness` responde `500` (e não `503`) quando uma dependência
  cai, porque o filtro global quebra com o corpo do Terminus, e expõe mensagens
  internas das dependências numa rota pública e sem rate limit.
- `main.ts` termina com `void bootstrap()` sem tratamento; `worker.ts` só define
  `process.exitCode = 1`.

## Em Escopo

- Limites explícitos no pool do PostgreSQL e no retry de conexão do boot.
- Falha de boot encerra o processo com código 1 e log estruturado.
- API: erro de indisponibilidade do banco → `503 DATABASE_UNAVAILABLE`, sem
  alerta por rota e sem log de erro por requisição.
- Worker: monitor de dependências com histerese, fonte única do alerta de
  dependência (PostgreSQL, Redis de cache, Redis do BullMQ).
- Worker: pollers pulam o ciclo com o PostgreSQL indisponível e aplicam backoff
  exponencial com log só na transição.
- Readiness (#178): `503` estável, corpo sem detalhes internos, resultado em cache
  curto com chamada única compartilhada.
- Documentação: fluxogramas, inventário de ferramentas de observabilidade,
  configuração, deploy, segurança e erros.

## Fora De Escopo

- Heartbeat externo (cron + Healthchecks.io), versionado no `danfy-infra`.
- Stack de métricas (postgres_exporter, VictoriaMetrics, vmalert): adiada.
- Circuit breaker genérico no banco e `@nestjs/resilience` (exige Nest 12).
- Restringir a readiness à rede interna: o CD valida a readiness pública.
- Classificar falhas do Redis na API: continuam `500` com alerta por rota (com
  cooldown por rota). Só a indisponibilidade do PostgreSQL vira `503` silencioso.
- Backups do PostgreSQL (#151).

## Regras

### Pool E Boot

- RB-01: Abrir conexão ou obter conexão livre do pool espera no máximo
  `POSTGRES_CONNECTION_TIMEOUT_MS` (padrão 5000).
- RB-02: Toda sessão define `statement_timeout = POSTGRES_STATEMENT_TIMEOUT_MS`
  (padrão 30000 na API e 60000 no worker) e o cliente desiste da resposta após
  `POSTGRES_QUERY_TIMEOUT_MS` (padrão: statement + 5000).
- RB-03: `keepAlive` ligado; `application_name` = `danfy-api` ou `danfy-worker`.
- RB-03a: O boot falha se o `POSTGRES_QUERY_TIMEOUT_MS` efetivo não for maior que
  o `POSTGRES_STATEMENT_TIMEOUT_MS` efetivo; senão consulta lenta viraria `503`
  silencioso em vez de `500` com alerta (RA-03).
- RB-04: O boot tenta conectar `POSTGRES_CONNECT_RETRY_ATTEMPTS` vezes (padrão 10)
  com intervalo `POSTGRES_CONNECT_RETRY_DELAY_MS` (padrão 3000).
- RB-05: Falha no boot da API ou do worker registra `BOOTSTRAP_FAILED` (sem
  segredos) e encerra com `process.exit(1)`.
- RB-06: Migrations via CLI (`data-source.ts`) não herdam esses limites.

### API

- RA-01: Erro classificado como indisponibilidade do PostgreSQL responde
  `503 DATABASE_UNAVAILABLE` com `Retry-After: 5`, mensagem fixa, sem detalhes do
  driver, sem log `UNHANDLED_HTTP_EXCEPTION` e sem alerta.
- RA-02: Classificação: códigos SQLSTATE `08000`, `08001`, `08003`, `08004`,
  `08006`, `57P01`, `57P02`, `57P03`, `53300`; erros de rede `ECONNREFUSED`,
  `ECONNRESET`, `ETIMEDOUT`, `EHOSTUNREACH`, `ENETUNREACH`, `ENOTFOUND`,
  `EAI_AGAIN`, `EPIPE`; mensagens do `pg`/`pg-pool` de timeout de conexão
  (`timeout exceeded when trying to connect`, `timeout expired`), conexão
  encerrada (prefixo `Connection terminated`), cliente não consultável e
  `Query read timeout`. Também quando o erro vem embrulhado em `QueryFailedError`
  (`driverError`), em `cause` ou em `AggregateError.errors` (conexão dual-stack).
- RA-03: `57014` (query cancelada por `statement_timeout`) **não** é
  indisponibilidade: continua `500` com alerta, porque indica consulta lenta.
- RA-04: A linha de log de requisição do `pino-http` para respostas `503` sai em
  `warn`; os demais `5xx` continuam em `error`.

### Worker: Monitor De Dependências

- RM-01: A cada `DEPENDENCY_MONITOR_INTERVAL_MS` (padrão 15000) o worker sonda
  `postgres` (`SELECT 1`), `redis-cache` e `redis-bullmq` (`PING`), cada sonda com
  limite `DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS` (padrão 2000).
- RM-02: Máquina de estados por dependência com histerese:
  `DEPENDENCY_MONITOR_FAILURE_THRESHOLD` (padrão 3) falhas seguidas → DOWN;
  `DEPENDENCY_MONITOR_RECOVERY_THRESHOLD` (padrão 2) sucessos seguidos → UP.
- RM-03: Na transição para DOWN: um log `DEPENDENCY_UNAVAILABLE` e um alerta
  `CRITICAL` com `alertKey` `worker:dependency:{dependência}`. Na volta para UP:
  um log `DEPENDENCY_RECOVERED` e um alerta `RESOLVED` com a mesma chave. Nenhum
  log nos ciclos sem transição.
- RM-04: O worker é a única fonte de alerta de dependência. A API não alerta por
  indisponibilidade de dependência.
- RM-05: O estado é consultável por outros componentes do worker.

### Worker: Pollers

- RP-01: Pollers que dependem do PostgreSQL (outbox, reconciliador de e-mails,
  reconciliador de assets) pulam o ciclo sem log enquanto o monitor indica
  `postgres` em DOWN ou RECUPERANDO (só voltam depois que a dependência é
  declarada UP).
- RP-02: Falhas seguidas de um poller aplicam backoff exponencial a partir do
  intervalo normal até `WORKER_POLLER_BACKOFF_MAX_MS` (padrão 60000), contado a
  partir do início do ciclo que falhou; `WORKER_POLLER_FAILING` na primeira falha
  da sequência e a cada 10 falhas seguidas (com `errorName` e `errorCode`
  SQLSTATE/errno, nunca mensagem), e um `WORKER_POLLER_RECOVERED` no primeiro
  sucesso depois dela.
- RP-03: Idempotência, `SKIP LOCKED`, leases e deduplicação do outbox não mudam:
  nenhum evento perdido ou duplicado.

### Readiness (#178)

- RR-01: `GET /health/readiness` responde `200` ou `503` com
  `{ object: 'health.readiness', status: 'ok' | 'error', checks: { postgres, redis, memory_heap } }`,
  cada check `up` ou `down`. Nunca mensagem de erro, endereço, porta ou credencial.
- RR-02: O resultado fica em cache por `HEALTH_READINESS_CACHE_TTL_MS` (padrão
  5000); chamadas simultâneas sem cache válido compartilham a mesma verificação.
- RR-03: Readiness indisponível não gera `UNHANDLED_HTTP_EXCEPTION` nem alerta.
- RR-04: O filtro global nunca falha com `HttpException` cujo corpo tenha `error`
  não textual; usa o código do status HTTP.
- RR-05: Liveness não muda.

## Critérios De Aceitação

- [ ] Com o PostgreSQL inalcançável (Toxiproxy), uma rota que consulta o banco
  responde `503 DATABASE_UNAVAILABLE` em até ~6 s, sem alerta e sem
  `UNHANDLED_HTTP_EXCEPTION`.
- [ ] Com o PostgreSQL fora, o worker emite exatamente um `DEPENDENCY_UNAVAILABLE`
  e um alerta `CRITICAL`; ao voltar, um `DEPENDENCY_RECOVERED` e um `RESOLVED`,
  sem reiniciar o processo.
- [ ] Oscilação abaixo do limite (1–2 falhas) não gera alerta.
- [ ] Outbox pula ciclos com o banco DOWN, processa depois da volta e nenhum
  evento é perdido ou duplicado.
- [ ] Readiness com dependência fora responde `503` com o corpo da RR-01, sem
  detalhes internos; 100 chamadas em 1 s geram no máximo uma verificação real.
- [ ] Boot sem banco termina com código 1 após as tentativas configuradas.
- [ ] Documentação e inventário de ferramentas atualizados.
