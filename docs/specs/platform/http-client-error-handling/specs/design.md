---
area: platform
feature: http-client-error-handling
type: spec-design
status: current
related:
  - ./requirements.md
  - ./decisions.md
  - ./tasks.md
---

# Design - Erros De Cliente Antes Do Roteamento Sem 500 Nem Alerta

## Camadas Tocadas

| Arquivo | Mudança |
|---|---|
| `api/src/common/filters/app-exception.filter.ts` | Ramo para erros de cliente `http-errors`; fallback `UNMATCHED_ROUTE` |
| `api/src/shared/observability/constants/observability.constants.ts` | Constante `UNMATCHED_ROUTE` (ex.: `OBSERVABILITY_UNMATCHED_ROUTE`) |
| `api/src/common/filters/app-exception.filter.spec.ts` | Casos RC-01..RC-07 |
| `api/test/observability.e2e-spec.ts` | Casos reais do `body-parser` |

Sem schema, migration, evento, fila ou dependência nova.

## Detecção

Type guard local ao filtro, no mesmo contrato que o `finalhandler` do Express usa:

```ts
interface ExposedClientHttpError {
  status?: unknown;
  statusCode?: unknown;
  expose?: unknown;
}

function resolveExposedClientErrorStatus(exception: unknown): number | null
```

- Objeto não nulo; status = `status` se inteiro, senão `statusCode` se inteiro.
- Retorna o status só quando `400 <= status <= 499` e `expose === true`.
- Avaliado em `toErrorResponse` depois de `DomainError`/`ApplicationError` e de
  `HttpException`, antes do fallback `500`.
- Não importa `http-errors` nem `body-parser`: duck typing evita dependência
  direta e cobre qualquer middleware que siga o padrão.

## Resposta

- `code`: `HttpStatus[status]` passado por `toErrorCode` (já existente); se
  `HttpStatus[status]` não existir, `BAD_REQUEST`.
- `message`: mapa fixo centralizado (`as const`) para `PAYLOAD_TOO_LARGE`
  (`'Request body is too large.'`), `UNSUPPORTED_MEDIA_TYPE`
  (`'Unsupported request body encoding or charset.'`) e padrão
  (`'Malformed request.'`). Nunca `exception.message`.
- `details: null`.
- Como `statusCode !== 500`, o bloco de log/alerta de `catch()` não executa
  (RC-04), sem condição extra.

## Rota Não Casada

`normalizeRoute`: sem `route.path` string não vazia, retorna a constante
`UNMATCHED_ROUTE`. Remove o tratamento de pathname (`split('?')`, troca de UUID e
número). `OperationalAlertKeys.http500` não muda; passa a receber a constante.

## Testes

- Unit (`app-exception.filter.spec.ts`): usar `createError` de `http-errors`
  (já instalado transitivamente; só em teste) ou objeto equivalente; afirmar
  status, `code`, mensagem fixa, ausência de `notify`/log; 4xx com
  `expose: false` e 5xx seguem `500` com alerta; rota ausente → `UNMATCHED_ROUTE`
  em log e `alertKey`; rota casada inalterada.
- E2E (`observability.e2e-spec.ts`): app real com parser padrão do Nest; `POST`
  em rota inexistente com charset inválido (415), `Content-Encoding: xyz` (415),
  corpo > 100 KB (413), JSON malformado (400); afirmar contrato de erro e que
  `notify` não foi chamado; o teste existente de `500` deve afirmar a `alertKey`
  de rota casada.

## Documentação

- `docs/errors/README.md` e `docs/integrations/errors.md`: `PAYLOAD_TOO_LARGE`,
  `UNSUPPORTED_MEDIA_TYPE`, `BAD_REQUEST` gerados antes do roteamento.
- `docs/platform/observability/concepts/metrics-and-alerts.md` e `README.md`:
  `alertKey` com `UNMATCHED_ROUTE`; erros `4xx` do parser não alertam.
- `docs/security/README.md`: consumo de recursos sem autenticação mitigado.
