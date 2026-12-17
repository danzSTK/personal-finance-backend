---
area: platform
type: reference
status: current
last_reviewed: 2026-12-17
related:
  - ../README.md
  - ../concepts/alerting-layers.md
  - ../concepts/metrics-and-alerts.md
  - ../concepts/logging-and-correlation.md
  - ../flows/dependency-monitoring.md
  - ../flows/runbook-dependency-down.md
  - ../../workers/worker-operations.md
  - ../../ci-cd/continuous-delivery.md
  - ../../../deploy.md
  - ../../../configuration.md
  - ../../../specs/platform/database-availability/specs/decisions.md
---

# Inventário de Ferramentas de Observabilidade e Operação

Fonte única do que observa, alerta e protege a operação do Danfy: ferramentas internas (código deste repositório) e externas (VM, SaaS, CI). Para a lógica de quem alerta o quê, veja [Camadas de alerta](../concepts/alerting-layers.md).

Regras deste documento:

- só **nomes** de variáveis e de segredos aparecem aqui; tokens, chat ids, URLs de ping e UUIDs nunca são documentados nem versionados;
- toda ferramenta nova de observabilidade ou operação entra nesta tabela no mesmo PR que a introduz;
- "Responsável" é o dono operacional: `backend` é este repositório; `danfy-infra` é o repositório de infraestrutura da VM.

## Ferramentas Internas (código deste repositório)

| Ferramenta | Finalidade | Onde roda | Responsável | Custo / plano | Alerta | Segredos (nomes) | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Logs estruturados Pino (`nestjs-pino`) | JSON no `stdout` com política Zero-PII e `redact` global | API e worker | backend | sem custo | não alerta; é a fonte para busca e para a coleta do Vector | — | ativo |
| Correlação (`X-Request-Id`, `runWithJobLogContext`) | liga log, alerta, requisição HTTP e job BullMQ | API e worker | backend | sem custo | não alerta; `requestId`/`jobId` acompanham logs e alertas | — | ativo |
| `OperationalAlertService` | deduplica (cooldown em Redis), enriquece e despacha alertas operacionais | API e worker | backend | sem custo | `CRITICAL`, `WARN` e `RESOLVED` por `alertKey` (ex.: `api:http-500:*`, `worker:dependency:*`) | — | ativo |
| Telegram Bot `@danfy_alerts_bot` | canal de entrega do `OperationalAlertService`; posta no grupo Telegram `Danfy · Produção` | Telegram Bot API (chamada pelo backend) | backend | gratuito | entrega todos os alertas do serviço acima | `TELEGRAM_ALERTS_ENABLED`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALERT_CHAT_ID` | ativo em produção |
| `IMetricsRecorder` (`StructuredLogMetricsRecorder`) | contadores e durações de baixa cardinalidade, emitidos como log `METRIC_RECORDED` | API e worker | backend | sem custo | não alerta; consulta por log | — | ativo (métricas baseadas em log) |
| `GET /health/liveness` | processo da API está vivo; sem dependências externas | API (público via nginx) | backend | sem custo | consumido pelo check público do Healthchecks.io | — | ativo |
| `GET /health/readiness` | `postgres`, `redis` e `memory_heap`; `200`/`503` com corpo mínimo e cache de 5 s | API (público via nginx e `127.0.0.1`) | backend | sem custo | consumido pelo CD e pelo heartbeat externo; não alerta por si | — | ativo |
| Healthcheck do worker (`node dist/worker-health.js`, `HEALTHCHECK` do Docker; no host local, `npm run health:worker`) | valida PostgreSQL, os dois Redis e o heartbeat da instância | container do worker | backend | sem custo | `unhealthy` no Docker; consumido pelo heartbeat externo | — | ativo |
| `DependencyHealthMonitor` | sonda PostgreSQL, Redis de cache e Redis do BullMQ a cada 15 s com histerese 3/2 | **somente worker** | backend | sem custo | `CRITICAL` na queda e `RESOLVED` na volta, `alertKey` `worker:dependency:{postgres\|redis-cache\|redis-bullmq}` | — | ativo |

## Ferramentas Externas (VM, SaaS e CI)

| Ferramenta | Finalidade | Onde roda | Responsável | Custo / plano | Alerta | Segredos (nomes) | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Vector | coleta os logs dos containers e os encaminha ao VictoriaLogs | VM de produção | danfy-infra | sem custo (open source) | não alerta | — | ativo |
| VictoriaLogs | armazenamento e busca de logs; escuta somente em `127.0.0.1:9428` (sem exposição pública) | VM de produção | danfy-infra | sem custo (open source) | não alerta | — | ativo |
| Heartbeat externo | cron a cada minuto (`/etc/cron.d/danfy-heartbeat` → `/usr/local/bin/danfy-heartbeat`): pinga o check interno se `GET /health/readiness` via `127.0.0.1` responde 2xx e o worker está `healthy`; pinga o check público se a liveness pública responde | VM de produção | danfy-infra (script, cron e runbook `docs/runbooks/heartbeat-monitoring.md`) | sem custo | indiretamente: a falta de ping vira alerta no Healthchecks.io | `HC_INTERNAL_URL` e `HC_PUBLIC_URL` em `/opt/danfy/secrets/heartbeat.env`, copiadas dos segredos `HEALTHCHECKS_PING_URL_INTERNAL` e `HEALTHCHECKS_PING_URL_PUBLIC` do Bitwarden | ativo |
| Healthchecks.io | detecta **silêncio** dos pings e alerta | SaaS | operação | Hobbyist (gratuito) | ver tabela de checks abaixo | URL de ping de cada check (segredos acima) | ativo |
| Bitwarden Secrets Manager | cofre dos segredos de produção; projeto `Danfy Production` | SaaS | operação | plano atual da conta | não alerta | nomes dos segredos do projeto (ex.: `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALERT_CHAT_ID`, `HEALTHCHECKS_PING_URL_INTERNAL`, `HEALTHCHECKS_PING_URL_PUBLIC`); copiados para os env files em `/opt/danfy/secrets/` da VM | ativo |
| GitHub Actions (CI/CD) | CI do backend; o CD valida os health checks internos e a **readiness pública** antes de concluir o deploy ou acionar o rollback | GitHub | backend | plano atual do repositório | falha do workflow notifica pelo GitHub | segredos de deploy do GitHub Actions (ver [CD](../../ci-cd/continuous-delivery.md)) | ativo |

### Checks do Healthchecks.io

Plano Hobbyist, 2 checks, período de 1 minuto e _grace_ de 3 minutos. Integrações: e-mail e o grupo Telegram `Danfy · Produção` via `@HealthchecksBot`.

| Check | O que o ping garante | Falha que revela |
| --- | --- | --- |
| `Danfy Prod Interno` | `GET /health/readiness` respondeu `200` via `127.0.0.1` **e** o worker está `healthy` | API sem readiness, PostgreSQL ou Redis indisponíveis, worker parado ou `unhealthy`, VM ou cron parados |
| `Danfy Prod Publico` | `GET /health/liveness` pelo caminho completo DNS → Cloudflare → TLS → nginx → API | DNS, Cloudflare, certificado, nginx ou API inacessíveis para o usuário externo |

Os dois checks são distintos de propósito: o interno enxerga dependências por dentro; o público enxerga o que o usuário enxerga. A fronteira de `/health` permanece: Telegram e integrações não críticas (SEFAZ) nunca entram nos endpoints.

## Ferramentas Avaliadas e Não Adotadas

| Ferramenta | Motivo |
| --- | --- |
| UptimeRobot | redundante com o check público do Healthchecks.io, que já cobre o caminho DNS → Cloudflare → TLS → nginx → API |
| Better Stack | o plano gratuito é restrito a uso pessoal; não serve a um produto em operação |
| Stack de métricas (`postgres_exporter`, `node_exporter`, VictoriaMetrics, `vmalert`, Alertmanager) | adiada (DEC-006): cabe na VM, mas o custo de manutenção contraria a decisão V1 sem Prometheus. Reavaliar com usuários pagantes ou junto dos backups (#151) |
| `@nestjs/resilience` | a versão 1.0.0 exige Nest 12 e mantém estado por processo; sem circuit breaker genérico no banco (DEC-003) |

Decisões completas em [decisions.md](../../../specs/platform/database-availability/specs/decisions.md).
