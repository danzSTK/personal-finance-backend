# `observability.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/observability.e2e-spec.ts`
- Categoria: E2E HTTP isolado.
- Objetivo: validar a integração HTTP de `ObservabilityModule.forApi()` com `Logger` (`nestjs-pino`), `HealthController`, `AppExceptionFilter`, propagação de `X-Request-Id` via `AsyncLocalStorage` e disparo seletivo de alertas em erro `500`.
- Fora de escopo: envio real ao Telegram Bot API, PostgreSQL, Redis, BullMQ e processo Worker.

## Comportamentos comprovados

- `GET /health/liveness` responde `200` sem dependências do Telegram, registra `OPERATIONAL_ALERT_NOTIFIER`, retorna `X-Request-Id` em UUID v4 e não dispara alerta;
- `GET /health/readiness` repassa o corpo mínimo do `ReadinessService` (`object: 'health.readiness'`, `status`, `checks` com `up`/`down`): `200` com `Cache-Control: no-cache, no-store, must-revalidate` quando tudo está `up` e `503` estável com o mesmo corpo, sem `OperationalAlertService.notify`, quando uma dependência está `down`;
- `X-Request-Id` válido enviado pelo cliente (`frontend-trace_2026.01`) é ecoado no header de resposta e propagado em `getObservabilityContext()?.requestId`;
- `X-Request-Id` inválido ou fora do padrão (`invalid space value!`) é descartado e substituído por um novo UUID v4 tanto no header de resposta quanto no contexto;
- erros `4xx` (`BadRequestException` retornando `400`) não disparam `OperationalAlertService.notify`;
- erro `500` inesperado em rota parametrizada (`/observability-test/items/:id/boom`) retorna `X-Request-Id` e dispara `OperationalAlertService.notify` com severidade `CRITICAL`, `event: 'UNHANDLED_HTTP_EXCEPTION'`, `requestId` e `alertKey` normalizada (`api:http-500:GET:/observability-test/items/:id/boom`).
- erros do parser de corpo antes do roteamento, em `POST` para rota inexistente, respondem no contrato padrão de erro sem disparar `OperationalAlertService.notify`: `charset` inválido e `Content-Encoding` desconhecido → `415 UNSUPPORTED_MEDIA_TYPE`; JSON acima de 100 KB → `413 PAYLOAD_TOO_LARGE`; JSON malformado → `400 BAD_REQUEST`.

## Composição

- Componentes reais: aplicação NestJS com `ObservabilityModule.forApi()`, `Logger` (`nestjs-pino`), `HealthController`, controlador de teste `ObservabilityTestController`, `AppExceptionFilter`, `OperationalAlertService`, `NoopOperationalAlertNotifier` (`NODE_ENV=test`) e Supertest.
- Componentes mockados: `HealthCheckService` e `ReadinessService` (a verificação real de PostgreSQL/Redis é coberta pelo unitário do serviço e pela integração `database-unavailability`); `jest.spyOn(operationalAlertService, 'notify')` observa os disparos de alerta.

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| Nenhuma     | —      | processo Jest   | —           |

- Docker: não utiliza.
- Rede externa: nenhuma.
- Credenciais reais: nenhuma (`NODE_ENV=test` força `NoopOperationalAlertNotifier` e `LOG_LEVEL=silent`).
- Portas: nenhuma porta fixa; usa servidor HTTP efêmero via Supertest.

## Isolamento e cleanup

Força `NODE_ENV=test`, `PROCESS_ROLE=api` e `LOG_LEVEL=silent` em `beforeAll`, restaura `process.env` e encerra `app.close()` em `afterAll`, e limpa mocks com `jest.clearAllMocks()` em `beforeEach`.

## Execução

```bash
# Diagnóstico direcionado
npm run test:e2e -- observability.e2e-spec.ts

# Validação agregada obrigatória
npm run test:e2e
```

- Job de CI: `Unit and E2E tests`.
- Falhas de ambiente conhecidas: nenhuma dependência externa além de Node.js/Jest.

## Quando atualizar

Atualizar esta página quando mudarem o contrato de `X-Request-Id`, a normalização de rotas no `AppExceptionFilter`, o comportamento do `/health/liveness`, o módulo `ObservabilityModule.forApi()` ou os mocks dos indicadores de health.
