# `worker-dependency-monitor.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/worker-dependency-monitor.integration-spec.ts`
- Categoria: integração
- Objetivo: provar que o monitor de dependências do worker emite exatamente um
  log e um alerta por transição do PostgreSQL (queda e volta, sem reiniciar o
  processo) e que o outbox pula os ciclos com o banco fora e publica todos os
  eventos depois da recuperação.
- Fora de escopo: API (`503 DATABASE_UNAVAILABLE`, readiness), boot sem banco,
  Telegram real e queda dos Redis (coberta por testes unitários da máquina de
  estados).

## Comportamentos comprovados

- Com o banco acessível, eventos do outbox são publicados e nenhum alerta sai.
- Com o proxy do PostgreSQL cortado, o monitor declara `postgres` DOWN após o
  limite de falhas e emite um `DEPENDENCY_UNAVAILABLE` e um alerta `CRITICAL`
  com a chave `worker:dependency:postgres`.
- Enquanto DOWN, o outbox não tenta reivindicar mensagens e nada é publicado.
- Ao restaurar o proxy, o monitor emite um `DEPENDENCY_RECOVERED` e um alerta
  `RESOLVED` com a mesma chave; eventos criados antes e durante a queda são
  publicados uma única vez e ficam `PUBLISHED`.
- No máximo um `WORKER_POLLER_FAILING` por sequência e nenhuma credencial nos logs.

## Composição

- Componentes reais: `DependencyHealthMonitor` com as sondas de produção
  (`createDependencyProbes`), `OperationalAlertService` com cooldown em Redis
  real, `OutboxProcessorService`, `OutboxMessageRepository`, TypeORM/`pg`,
  `RedisService` e `BullmqOperationalRedisService`.
- Componentes mockados: notificador de alertas (coletor em memória no lugar do
  Telegram), `AppEventPublisher`/`EventRegistry` (registram o id publicado) e
  `Logger` (captura os logs estruturados). Intervalos curtos via variáveis de ambiente.

## Dependências de execução

| Dependência | Versão                                | Provisionamento | Obrigatória |
| ----------- | ------------------------------------- | --------------- | ----------- |
| PostgreSQL  | `postgres:16-alpine`                  | Testcontainers  | sim         |
| Redis       | `redis:7-alpine` (cache e BullMQ)     | Testcontainers  | sim         |
| Toxiproxy   | `ghcr.io/shopify/toxiproxy:2.12.0`    | Testcontainers  | sim         |

- Docker: obrigatório.
- Rede externa: não; rede Docker descartável.
- Credenciais reais: não; senhas sintéticas.
- Portas: efêmeras, mapeadas pelo Testcontainers.

## Isolamento e cleanup

Dados sintéticos em containers descartáveis. O teardown para o monitor e o
poller, destrói os `DataSource`, fecha os clientes Redis, remove o toxic do
proxy, para containers e rede e restaura as variáveis de ambiente alteradas,
mesmo após falha parcial.

## Execução

```bash
# Diagnóstico direcionado
npm run test:integration -- --runTestsByPath test/worker-dependency-monitor.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests` (Docker disponível).
- Falhas de ambiente conhecidas: ausência de Docker ou da imagem do Toxiproxy.

## Quando atualizar

Atualizar esta página quando mudarem os limiares/intervalos do monitor, o gate dos
pollers, o backoff, as chaves de alerta, as dependências ou o cleanup.
