# `database-unavailability.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/database-unavailability.integration-spec.ts`
- Categoria: integração.
- Objetivo: provar, com a API real (`ApiModule` sobre HTTP) e o PostgreSQL atrás do Toxiproxy, que a queda do banco depois do boot vira `503 DATABASE_UNAVAILABLE` rápido, sem alerta nem `UNHANDLED_HTTP_EXCEPTION`, que a readiness responde `503` com corpo mínimo e que tudo volta ao normal quando o banco retorna. Cobre também a falha de boot sem banco.
- Fora de escopo: monitor de dependências, backoff dos pollers e alertas do worker (suítes unitárias e de worker).

## Comportamentos comprovados

- Com o PostgreSQL acessível, `GET /users/usernames/:username/availability` responde `200` e `GET /health/readiness` responde `200` com `{ object: 'health.readiness', status: 'ok', checks: { postgres: 'up', redis: 'up', memory_heap: 'up' } }`.
- Proxy desabilitado (conexão recusada): a rota que consulta o banco responde `503`, `code: DATABASE_UNAVAILABLE`, `Retry-After: 5`, mensagem fixa, sem detalhes do driver e em menos de 6 s; a readiness responde `503` com `postgres: 'down'` e o corpo mínimo; nenhum `OperationalAlertService.notify` e nenhum `UNHANDLED_HTTP_EXCEPTION`. Ao reabilitar o proxy, rota e readiness voltam a `200` sem reiniciar o processo.
- Socket pendurado (toxic `timeout` com `timeout: 0` nos dois sentidos): o pool desiste pelos limites configurados (`POSTGRES_CONNECTION_TIMEOUT_MS=2000`, `POSTGRES_QUERY_TIMEOUT_MS=3000`) e a rota responde `503 DATABASE_UNAVAILABLE` em menos de 6 s, igualmente sem alerta nem log de exceção; removido o toxic, tudo se recupera.
- Boot sem PostgreSQL (`dist/main.js` e `dist/worker.js` com o proxy desabilitado, 2 tentativas e atraso de 100 ms): o processo registra `BOOTSTRAP_FAILED`, não vaza a senha do banco e termina com código `1`.

## Composição

- Componentes reais: `ApiModule` completo (guards, filtro global, TypeORM com as opções de pool de `createPostgresOptions`, Redis, BullMQ), `ReadinessService`, `AppExceptionFilter`, entrypoints compilados `dist/main.js` e `dist/worker.js` em subprocessos, Supertest.
- Componentes mockados: nenhum; `OperationalAlertService.notify` e `Logger.prototype.error` são apenas observados por `jest.spyOn`.

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| PostgreSQL | `postgres:16-alpine` | Testcontainers, rede dedicada (alias `postgres`) | sim |
| Redis (cache e BullMQ, bancos 0 e 1) | `redis:7-alpine` | Testcontainers, porta efêmera | sim |
| Toxiproxy | `ghcr.io/shopify/toxiproxy:2.12.0` | Testcontainers, mesma rede | sim |
| Build (`dist/`) | `npm run build` | executado por `npm run test:integration` | sim, para os cenários de boot |

- Docker: necessário.
- Rede externa: nenhuma; imagens vêm do registro local ou do pull padrão do Testcontainers.
- Credenciais reais: nenhuma; segredos e provedores (R2, Brevo, Google) são sintéticos.
- Portas: efêmeras; o Toxiproxy expõe duas portas de proxy mapeadas (`8666` para o cenário HTTP e `8667`, desabilitada, para o boot).

## Isolamento e cleanup

Dados sintéticos e prefixo BullMQ próprio. O `afterEach` reabilita o proxy e remove os toxics para que um cenário não contamine o seguinte. O `afterAll` fecha a aplicação, o `DataSource` de verificação, o Toxiproxy, os containers e a rede, mesmo após falha parcial. Os subprocessos de boot têm timeout de 60 s e são encerrados com `SIGKILL` se não saírem.

## Execução

```bash
# Diagnóstico direcionado (o build é feito pelo script)
npm run test:integration -- --runTestsByPath test/database-unavailability.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests` (Docker disponível; sem mudança de pipeline).
- Falhas de ambiente conhecidas: os cenários de boot dependem de `dist/main.js` e `dist/worker.js`; builds concorrentes no mesmo diretório (`deleteOutDir`) podem removê-los durante a execução local.

## Quando atualizar

Atualizar esta página quando mudarem os limites do pool, o contrato `503 DATABASE_UNAVAILABLE`, o corpo da readiness, o tratamento de falha de boot, as imagens ou o uso do Toxiproxy.
