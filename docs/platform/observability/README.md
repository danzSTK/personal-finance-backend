---
area: platform
type: index
status: current
last_reviewed: 2026-12-17
related:
  - ./concepts/logging-and-correlation.md
  - ./concepts/metrics-and-alerts.md
  - ./concepts/alerting-layers.md
  - ./flows/dependency-monitoring.md
  - ./flows/runbook-dependency-down.md
  - ./reference/tooling.md
  - ../README.md
  - ../workers/README.md
  - ../../configuration.md
  - ../../security/README.md
  - ../../notifications/README.md
  - ../../errors/README.md
  - ../../specs/platform/http-client-error-handling/specs/requirements.md
---

# Observabilidade da Plataforma (Nível 1)

Este contexto documenta a fundação transversal de observabilidade compartilhada pelos dois processos do Danfy Backend (`PROCESS_ROLE=api` e `PROCESS_ROLE=worker`), implementada em `api/src/shared/observability/`.

A arquitetura adota o **Nível 1** de observabilidade: entrega logs estruturados em JSON no `stdout`, correlação ponta a ponta (`requestId` e `jobId`), política estrita **Zero-PII**, porta desacoplada de métricas leves (`IMetricsRecorder`) e alertas operacionais ativos via Telegram Bot API — sem exigir containers adicionais (Prometheus, Loki, Grafana ou Alertmanager) na VPS e mantendo contratos prontos para evolução ao Nível 2.

## Fronteiras Arquiteturais

- **API e Worker unificados:** o módulo global `ObservabilityModule` expõe `ObservabilityModule.forApi()` e `ObservabilityModule.forWorker()`, mantendo separação de papéis (`processRole: 'api' | 'worker'`).
- **Separação de `notifications`:** alertas operacionais de infraestrutura/SRE destinados ao mantenedor via Telegram ficam isolados em `ObservabilityModule` e **nunca** devem ser misturados ao módulo `notifications` (e-mails transacionais de produto via Brevo para usuários finais).
- **Isolamento de `/health`:** integrações externas não críticas (como Telegram Bot API e futuras APIs fiscais) **jamais** entram nos checks de `/health/liveness` ou `/health/readiness`.

## Camadas de Alerta (Quem Alerta o Quê)

| Camada | Falha | Quem alerta | Resultado |
| --- | --- | --- | --- |
| Erro de aplicação | `500` inesperado numa rota da API | `AppExceptionFilter` | `CRITICAL` por rota (`api:http-500:{METHOD}:{NORMALIZED_ROUTE}`), com cooldown |
| Dependência fora | PostgreSQL, Redis de cache ou Redis do BullMQ indisponíveis após o boot | `DependencyHealthMonitor` (worker) | um `CRITICAL` na queda e um `RESOLVED` na volta (`worker:dependency:{postgres\|redis-cache\|redis-bullmq}`); com PostgreSQL fora a API responde `503 DATABASE_UNAVAILABLE` sem alertar; limitação atual: falhas de Redis na API continuam `500` com alerta por rota |
| Processo ou VM morta | API, worker, cron, VM, DNS, Cloudflare, TLS ou nginx fora | heartbeat externo (cron na VM) → Healthchecks.io | silêncio dos pings vira alerta no e-mail e no Telegram |

Detalhes em [Camadas de alerta](./concepts/alerting-layers.md); inventário de todas as ferramentas em [Tooling](./reference/tooling.md).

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

A máquina de estados do monitor (`UP → SUSPEITO → DOWN → RECUPERANDO → UP`, limiares 3/2, sonda a cada 15 s com limite de 2 s) está em [Monitoramento de dependências](./flows/dependency-monitoring.md).

## Eventos de Log e Chaves de Alerta de Disponibilidade

| Elemento | Quando | Observação |
| --- | --- | --- |
| `BOOTSTRAP_FAILED` | falha de boot da API ou do worker | sem segredos; seguido de `process.exit(1)` |
| `DEPENDENCY_UNAVAILABLE` | transição de uma dependência para `DOWN` | `{ dependency, consecutiveFailures }`; um por queda |
| `DEPENDENCY_RECOVERED` | transição para `UP` | `{ dependency, consecutiveSuccesses }`; um por recuperação |
| `WORKER_POLLER_FAILING` | primeira falha de uma sequência num poller e a cada 10ª falha seguida da mesma sequência | `{ errorName, errorCode }` (somente SQLSTATE/errno, sem mensagem do driver) |
| `WORKER_POLLER_RECOVERED` | primeiro sucesso após a sequência | uma vez |
| `worker:dependency:{postgres\|redis-cache\|redis-bullmq}` | `alertKey` do alerta de dependência | `CRITICAL` na queda, `RESOLVED` na volta |

Constantes em `api/src/shared/observability/constants/observability.constants.ts` (`ObservabilityLogEvents`, `MonitoredDependencies`, `OperationalAlertKeys.dependency`).

## Mapa do Contexto

### Conceitos

- [Logging Estruturado, Correlação e Zero-PII](./concepts/logging-and-correlation.md) — Engine unificada `nestjs-pino`/`pino`, JSON em produção vs `pino-pretty` em dev, contrato de `X-Request-Id`, `AsyncLocalStorage` em jobs BullMQ, redaction global, `sanitizeUrl` e supressão de ruído em `/health/*`.
- [Métricas Leves e Alertas Operacionais](./concepts/metrics-and-alerts.md) — Porta `IMetricsRecorder` (`StructuredLogMetricsRecorder`), `OperationalAlertService`, Telegram Bot API, cooldown distribuído em Redis com fallback em memória, fluxo `RESOLVED`, isolamento `fire-and-forget`, taxonomia de `alertKey` (rota não casada usa `UNMATCHED_ROUTE`; erros `4xx` do parser de corpo não alertam) e proteção de `/health`.
- [Camadas de Alerta](./concepts/alerting-layers.md) — Quem alerta o quê: erro de aplicação, dependência fora e processo/VM morta; regras de fronteira entre as camadas.

### Fluxos

- [Monitoramento de Dependências](./flows/dependency-monitoring.md) — Boot com retry, `503 DATABASE_UNAVAILABLE`, `DependencyHealthMonitor`, máquina de estados 3/2, logs e alertas por transição.
- [Runbook "Alerta: dependência fora"](./flows/runbook-dependency-down.md) — Significado do alerta, primeiros checks na VM e como é a recuperação.

### Referência

- [Inventário de Ferramentas](./reference/tooling.md) — Toda ferramenta interna e externa de observabilidade e operação (Pino, Telegram, Vector, VictoriaLogs, heartbeat, Healthchecks.io, Bitwarden, CI/CD) e as avaliadas e não adotadas.

### Referências Relacionadas

- [Configuração por variáveis de ambiente](../../configuration.md) — Parâmetros `LOG_LEVEL`, `TELEGRAM_*`, `ALERT_COOLDOWN_*`, `POSTGRES_*` de pool/boot, `DEPENDENCY_MONITOR_*` e `HEALTH_READINESS_CACHE_TTL_MS`.
- [Baseline de segurança](../../security/README.md) — Higiene de segredos e proibição de exposição de dados sensíveis em logs e payloads.
- [Workers e processamento assíncrono](../workers/README.md) — Contexto de execução de jobs BullMQ e operações do Worker.
- [Notificações transacionais](../../notifications/README.md) — Domínio de comunicação com usuários finais (separado de alertas operacionais).

## Responsabilidade da Pasta

Consulte esta pasta quando a tarefa envolver:

- Emissão de logs estruturados, correlação de requisições HTTP (`X-Request-Id`) ou jobs BullMQ (`runWithJobLogContext`).
- Revisão de política Zero-PII, `redact` ou sanitização de URLs em logs.
- Instrumentação de contadores/durações via `IMetricsRecorder` (`METRICS_RECORDER`).
- Criação ou ajuste de alertas operacionais via `OperationalAlertService` (`alertKey`, severidades e cooldown).
- Configuração de observabilidade e alertas via Telegram por ambiente.
- Indisponibilidade de PostgreSQL/Redis, readiness, heartbeat externo e inventário de ferramentas.

## Métricas e Alertas Registrados por Domínio

### `fiscal-notes` (SEFAZ-CE)

O módulo `fiscal-notes` instrumenta métricas via `IMetricsRecorder` e alertas operacionais via `OperationalAlertService` sem jamais incluir dados de `Consumidor`, HTML bruto ou chave de acesso completa (apenas `uf` e `maskAccessKeyForLog`):

- **Métricas (`FiscalNoteMetricNames`):**
  - `fiscal_notes.sefaz.query.total` (`uf`, `channel`, `outcome`)
  - `fiscal_notes.sefaz.query.duration_ms` (`uf`, `channel`, `outcome`)
  - `fiscal_notes.cache.lookup.total` (`uf`, `result`: `'hit' | 'miss'`)
  - `fiscal_notes.operations.total` (`operation`: `'preview' | 'import' | 'link' | 'get' | 'unlink'`)
- **Alertas Operacionais (`FiscalNoteLogEvents` / `FiscalNoteAlertKeys`):**
  - `FISCAL_NOTE_SEFAZ_CB_OPENED` (`CRITICAL`, chave `fiscal-notes:sefaz:cb:{uf}`) — abertura do Circuit Breaker da UF após falhas consecutivas de infraestrutura ou parser.
  - `FISCAL_NOTE_SEFAZ_CB_CLOSED` (`RESOLVED`, chave `fiscal-notes:sefaz:cb:{uf}`) — recuperação do Circuit Breaker na transição para `CLOSED`.
  - `FISCAL_NOTE_SEFAZ_PARSER_FAILURE` (`CRITICAL`, chave `fiscal-notes:sefaz:parser:{uf}`) — falha estrutural ou de integridade no parser HTML da SEFAZ.
  - `FISCAL_NOTE_SEFAZ_GLOBAL_RL_HIT` (`WARN`, chave `fiscal-notes:sefaz:global-rl:{uf}`) — cota global por minuto da UF atingida em cache miss.
  - `FISCAL_NOTE_UNKNOWN_QR_HOST` (`WARN`, chave `fiscal-notes:qr:unknown-host:{uf}`, com `host` em `metadata`) — URL de QR Code com host fora da allowlist (requisição externa bloqueada pelo backend).
- **Isolamento de `/health`:** o status do Circuit Breaker e a disponibilidade da SEFAZ **nunca** entram em `/health/liveness` ou `/health/readiness`.

### `auth` (Borda JWT, Sessões e Google OAuth)

- **Métricas (`ObservabilityMetricNames`):**
  - `auth_jwt_rejected_total` (`ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL`, labels: `reason`, `tokenKind`: `'access'`) — contador incrementado no `JwtAuthGuard` a cada rejeição JWT na borda HTTP. **Nunca sofre rate limit** (mantém contagem exata mesmo durante floods).
- **Logs (`ObservabilityLogEvents`):**
  - `AUTH_JWT_REJECTED` (`ObservabilityLogEvents.AUTH_JWT_REJECTED`, nível `warn`, sem alerta operacional) — emitido no `JwtAuthGuard` **somente** para categorias anômalas (`malformed_token`, `invalid_signature`, `invalid_token_type`, `missing_required_claim`), protegido por rate limiter em memória (`JwtRejectionLogRateLimiter`: máximo de `10` logs a cada `60s` por `reason`, emitindo `suppressedCount` no primeiro log após supressões). Campos exclusivos: `{ event, reason, tokenKind, suppressedCount? }`. **Regra Zero-PII:** nunca registra token, cookie, `jti`, `userId`, e-mail, IP ou cabeçalho `Authorization`.
  - `GOOGLE_OAUTH_CALLBACK_FAILED` (`warn`, sem alerta operacional) — troca do código OAuth rejeitada em `GET /auth/google/callback` ou `GET /auth/providers/link/google/callback` (`TokenError`, `AuthorizationError`, `InternalOAuthError`) rejeição do provedor sem erro, como consentimento negado (`ProviderRejection`), rejeição do `state`/cookie de navegador/sessão antes da troca do código (`MissingState`, `InvalidState`, `BrowserMismatch`, `SessionMismatch`) ou callback de vínculo sem `code` nem `error` (`MissingAuthorizationResponse`). Campos: `flow` (`login` | `link`) e `errorName` (nome da classe do erro, `ProviderRejection` ou o motivo do `state`). Nunca registra `code`, `state`, query string, mensagem do Google nem e-mail. O usuário é redirecionado com `error=google_oauth_failed`; a resposta não é `500` e não aciona `UNHANDLED_HTTP_EXCEPTION` nem `CRITICAL`.
  - `REFRESH_TOKEN_REPLAY_DETECTED` (`warn`, sem alerta operacional) — refresh token já rotado apresentado novamente em `POST /auth/refresh`; todas as sessões de refresh do usuário são revogadas e `credential_version` é incrementada. Campos: `userId`. Nunca registra token, `jti` nem cookie.
- **Valores exatos de `reason` (`JwtAuthRejectionReason` em `api/src/shared/auth/jwt-auth-rejection.ts`):** `missing_token`, `token_expired`, `token_not_active`, `malformed_token`, `invalid_signature`, `invalid_token_type`, `missing_required_claim`, `token_revoked`, `credential_version_mismatch`, `user_not_found`, `user_blocked`, `unknown`.
- **Triagem operacional:** diferenciar volume esperado (`token_expired`, `missing_token`) de picos anômalos em `invalid_signature`, `invalid_token_type`, `malformed_token` ou `token_revoked` / `credential_version_mismatch` (ver tabela detalhada e guia de investigação em [Métricas Leves e Alertas Operacionais](./concepts/metrics-and-alerts.md#telemetria-de-borda-jwt-auth_jwt_rejected_total-e-auth_jwt_rejected)).
