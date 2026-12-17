---
area: platform
type: concept
status: current
last_reviewed: 2026-12-15
related:
  - ../README.md
  - ./metrics-and-alerts.md
  - ../flows/dependency-monitoring.md
  - ../flows/runbook-dependency-down.md
  - ../reference/tooling.md
  - ../../workers/dependency-monitor-and-poller-backoff.md
  - ../../../specs/platform/database-availability/specs/requirements.md
---

# Camadas de Alerta (Quem Alerta o Quê)

O Danfy separa os alertas por **tipo de falha**. A intenção é que cada falha tenha uma única camada responsável por avisar, com uma mensagem na queda e uma na volta, sem repetição por rota ou por job. Há uma limitação atual para o Redis na API (veja as regras de fronteira).

| Camada | Falha coberta | Quem detecta | Sinal | Destino |
| --- | --- | --- | --- | --- |
| 1. Erro de aplicação | exceção inesperada numa rota da API (`500 INTERNAL_SERVER_ERROR`) | `AppExceptionFilter` | `CRITICAL` com `alertKey` `api:http-500:{METHOD}:{NORMALIZED_ROUTE}` e cooldown | Telegram (`@danfy_alerts_bot`) |
| 2. Dependência fora | PostgreSQL, Redis de cache ou Redis do BullMQ indisponíveis após o boot | `DependencyHealthMonitor` (somente worker) | um `CRITICAL` na queda e um `RESOLVED` na volta, `alertKey` `worker:dependency:{postgres\|redis-cache\|redis-bullmq}` | Telegram (`@danfy_alerts_bot`) |
| 3. Processo ou VM morta | API, worker, cron, VM, DNS, Cloudflare, nginx ou certificado inacessíveis | heartbeat externo (cron na VM, `danfy-infra`) + Healthchecks.io | **silêncio** dos pings por mais que o _grace_ de 3 min | e-mail e Telegram (`@HealthchecksBot`) |

## Regras de Fronteira

- **A API não alerta por indisponibilidade do PostgreSQL.** Banco indisponível vira `503 DATABASE_UNAVAILABLE` com `Retry-After: 5`, sem `UNHANDLED_HTTP_EXCEPTION` e sem alerta. Se a API alertasse por rota, uma queda do PostgreSQL geraria um alerta por rota a cada cooldown e nenhum diria qual dependência caiu.
- **Limitação atual: Redis na API não é classificado.** Falhas da API causadas por Redis fora (ex.: `MaxRetriesPerRequestError` e `Connection is closed.` do ioredis) **não** viram `503`: continuam `500 INTERNAL_SERVER_ERROR` com log `UNHANDLED_HTTP_EXCEPTION` e `CRITICAL` por rota (camada 1, com o cooldown por rota). O monitor do worker ainda emite o alerta único `worker:dependency:redis-cache` ou `worker:dependency:redis-bullmq`, então a queda do Redis pode gerar esse alerta mais os alertas por rota da API.
- **O worker é a fonte única do alerta de dependência** (DEC-001). A sonda dedicada não depende de tráfego da API.
- **Se o próprio worker morrer, a camada 3 avisa.** O monitor não vigia a si mesmo: o heartbeat externo exige o worker `healthy` para pingar.
- **Erro lento não é queda.** `57014` (query cancelada por `statement_timeout`) continua `500` com alerta da camada 1, porque indica consulta lenta ou bug (DEC-005).
- **Erros `4xx`** (validação, autenticação, regra de negócio) nunca alertam.
- **`/health/*` não depende de Telegram nem de integrações não críticas.** O alerta nunca é pré-requisito de readiness.

## Por Que Três Camadas

| Cenário | Camada que avisa | Por que as outras ficam em silêncio |
| --- | --- | --- |
| Bug numa rota | 1 | dependências e processo estão saudáveis |
| PostgreSQL cai com API e worker vivos | 2 | a API devolve `503` sem alertar; o heartbeat interno também sinaliza se a readiness ficar `503` por mais que o _grace_ |
| Redis cai com API e worker vivos | 2 e 1 (limitação atual) | o monitor alerta uma vez; rotas da API que usam Redis falham com `500` e alertam por rota até o Redis voltar |
| VM desligada, container morto, cron parado | 3 | o worker morto não consegue alertar sobre si |
| Certificado expirado ou DNS quebrado | 3 (check público) | a API segue saudável por dentro |

Quando a camada 2 e a camada 3 sinalizam o mesmo incidente (dependência fora por mais de alguns minutos), são alertas complementares de canais independentes: o primeiro diz **qual** dependência, o segundo confirma o impacto externo.

## Itens Relacionados

- Mecânica do monitor e diagramas: [Monitoramento de dependências](../flows/dependency-monitoring.md).
- Primeiro atendimento: [Runbook "Alerta: dependência fora"](../flows/runbook-dependency-down.md).
- Cooldown, `RESOLVED` e canal Telegram: [Métricas e alertas](./metrics-and-alerts.md).
- Inventário das ferramentas: [Tooling](../reference/tooling.md).
