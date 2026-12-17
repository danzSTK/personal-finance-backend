---
area: platform
feature: http-client-error-handling
type: spec-requirements
status: current
related:
  - ../../../../errors/README.md
  - ../../../../platform/observability/README.md
  - ../../../../platform/observability/concepts/metrics-and-alerts.md
  - ../../../../security/README.md
  - ../../observability/specs/requirements.md
---

# Requirements - Erros De Cliente Antes Do Roteamento Sem 500 Nem Alerta

## Estado De Aprovação

Correção aprovada pelo responsável pelo produto em 2026-12-10.

## Objetivo

Requisições que o parser de corpo rejeita antes do roteamento (charset inválido,
`Content-Encoding` desconhecido, corpo acima do limite) devem receber `4xx` com
código estável, sem `500`, sem log `UNHANDLED_HTTP_EXCEPTION` e sem alerta
operacional. A chave de deduplicação de alertas `500` nunca pode depender do path
bruto enviado pelo cliente.

## Contexto

Até `0.4.1`, o `body-parser` lança erros no padrão `http-errors` (objeto com
`status`/`statusCode` 4xx e `expose: true`) antes de rotas e guards. O Nest só
converte `SyntaxError`/`URIError`; o restante chega ao `AppExceptionFilter`, que
trata todo erro desconhecido como `500 INTERNAL_SERVER_ERROR`, registra
`UNHANDLED_HTTP_EXCEPTION` e dispara alerta `CRITICAL`. Sem `request.route`,
`normalizeRoute` usa o pathname bruto, então cada path novo gera `alertKey` nova,
o cooldown não deduplica e cada requisição grava uma chave
`obs:alert:cooldown:*` no Redis de cache/sessão. Tudo isso sem autenticação.

## Em Escopo

- Tratar no `AppExceptionFilter` erros de cliente no padrão `http-errors`.
- Substituir o fallback de rota não casada por constante em log e `alertKey`.
- Testes unitários e E2E; documentação de erros, observabilidade e segurança.

## Fora De Escopo

- Alterar limites do parser de corpo (`100kb` padrão) ou o parser em si.
- Mudar o momento em que o cooldown é gravado no `OperationalAlertService`.
- Restrição de ingress e memória do Redis (tratadas no repositório de infra).

## Regras

- RC-01: WHEN o filtro recebe um erro que não é `DomainError`, `ApplicationError`
  nem `HttpException`, cujo `status` (ou `statusCode`) é inteiro entre 400 e 499 e
  cujo `expose` é `true`, THE SYSTEM SHALL responder com esse status no contrato
  padrão de erro (`statusCode`, `code`, `message`, `path`, `timestamp`, `details`).
- RC-02: O `code` é derivado do status: `413 → PAYLOAD_TOO_LARGE`,
  `415 → UNSUPPORTED_MEDIA_TYPE` e qualquer outro 4xx → nome do `HttpStatus`
  correspondente em `UPPER_SNAKE_CASE` (ex.: `400 → BAD_REQUEST`). Status sem nome
  conhecido usa `BAD_REQUEST`.
- RC-03: A `message` é fixa por código e nunca repete a mensagem do erro original
  (que pode conter valores enviados pelo cliente, como o charset). `details` é
  `null`.
- RC-04: Esses erros não geram log `UNHANDLED_HTTP_EXCEPTION` nem chamam
  `OperationalAlertService`.
- RC-05: Erros com status 5xx, sem status numérico ou com `expose !== true`
  continuam como `500 INTERNAL_SERVER_ERROR` com log e alerta.
- RC-06: WHEN não há `request.route` (rota não casada ou erro antes do roteamento),
  THE SYSTEM SHALL usar a constante `UNMATCHED_ROUTE` como rota normalizada no log
  `UNHANDLED_HTTP_EXCEPTION`, na `alertKey` (`api:http-500:{METHOD}:UNMATCHED_ROUTE`)
  e no resumo do alerta, nunca o path bruto.
- RC-07: Rotas casadas mantêm a normalização atual (`baseUrl` + `route.path`).

## Casos De Borda

- JSON malformado continua `400` (já convertido pelo Nest).
- `Content-Type: application/json; charset=foo` → `415 UNSUPPORTED_MEDIA_TYPE`.
- `Content-Encoding: xyz` → `415 UNSUPPORTED_MEDIA_TYPE`.
- JSON acima do limite → `413 PAYLOAD_TOO_LARGE`.
- Os casos acima valem tanto para rota existente quanto inexistente.

## Critérios De Aceitação

- [x] Unit: o filtro recebe `createError(415, ..., { type: 'charset.unsupported' })`,
  responde `415 UNSUPPORTED_MEDIA_TYPE` com mensagem fixa e não chama `notify`.
- [x] Unit: erro com `status` 4xx e `expose: false`, ou status 5xx, continua `500`
  com log e alerta.
- [x] Unit: sem `request.route`, log e `alertKey` usam `UNMATCHED_ROUTE`.
- [x] E2E: `POST` em rota inexistente com charset inválido → `415`; com
  `Content-Encoding` desconhecido → `415`; corpo acima do limite → `413`; nenhum
  alerta e nenhum log `UNHANDLED_HTTP_EXCEPTION`.
- [x] Documentação de erros, observabilidade e segurança atualizada.
