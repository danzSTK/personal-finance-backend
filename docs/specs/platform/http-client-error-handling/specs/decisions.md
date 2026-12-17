---
area: platform
feature: http-client-error-handling
type: spec-decisions
status: current
related:
  - ./requirements.md
  - ./design.md
---

# Decisions - Erros De Cliente Antes Do Roteamento Sem 500 Nem Alerta

## DEC-001 - Detecção Por Contrato `status` + `expose`

Status: accepted

Decision:
O filtro reconhece erros de cliente pelo contrato `http-errors` (`status` ou
`statusCode` 4xx com `expose === true`), o mesmo usado pelo `finalhandler` do
Express, em vez de importar classes do `body-parser`.

Reason:
Sem dependência direta nova; cobre qualquer middleware no mesmo padrão.
`expose === true` garante que só erros marcados como seguros para o cliente
deixam de ser `500`.

## DEC-002 - Mensagem Fixa Por Código

Status: accepted

Decision:
A mensagem da resposta vem de um mapa fixo. A mensagem do `body-parser` inclui
valores enviados pelo cliente (ex.: `unsupported charset "FOO"`) e não é refletida.

## DEC-003 - `UNMATCHED_ROUTE` Também No Log

Status: accepted

Decision:
Sem `request.route`, a constante substitui o path bruto no log e na `alertKey`.

Reason:
Path bruto no log é entrada não confiável e de cardinalidade ilimitada; o
`request completed` do `pino-http` já registra a URL da requisição para
diagnóstico.
