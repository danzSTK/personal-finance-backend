# Módulo Health — Instruções Locais

Este módulo expõe probes de liveness e readiness para orquestradores (Docker, Kubernetes) e monitoramento operacional da API.

## Documentação Obrigatória
Antes de planejar ou alterar código neste módulo, leia:
- `docs/deploy.md` — Seção de monitoramento e probes HTTP de readiness.
- `docs/platform/ci-cd/` — Verificações operacionais de saúde e CI.

## Regras de Fronteira e Invariantes
- **Endpoints Públicos:** Endpoints `/health` são públicos e utilizam o decorator `@Public()`.
- **Readiness:** A verificação de readiness valida a conectividade real com PostgreSQL e Redis sem abrir transações demoradas.
- **Isolamento:** Não acople regras de negócio ou use cases de domínio aos controllers de saúde.
- **Readiness (corpo e cache):** `GET /health/readiness` responde `{ object: 'health.readiness', status: 'ok' | 'error', checks: { postgres, redis, memory_heap } }` com `up`/`down` e `503` quando algum check está `down`. Nunca inclua mensagens de erro, endereços, portas ou credenciais no corpo (RR-01). A verificação vive em `ReadinessService`: sondas de 1 s (`SELECT 1`, `PING`), cache em memória por `HEALTH_READINESS_CACHE_TTL_MS` e uma única verificação em voo compartilhada (RR-02).
- **Sem alerta e sem `UNHANDLED_HTTP_EXCEPTION`:** dependência fora é resposta normal `503` do controller, não exceção; o alerta de dependência é do monitor do worker (RM-04).
- **Liveness:** continua sem checar dependências (RR-05).
- **Pública:** a rota segue `@IsPublic()` e `@SkipThrottle()`; o custo é limitado pelo cache. O CD e o heartbeat dependem apenas do status HTTP.
