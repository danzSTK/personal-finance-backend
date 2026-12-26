---
area: architecture
type: reference
status: current
last_reviewed: 2026-12-24
related:
  - ../README.md
  - ./module-boundaries.md
  - ../auth/reference/api-and-routes.md
  - ../specs/auth/auth-error-contract-v2/specs/requirements.md
  - ../specs/shared/service-unavailable-handling/specs/requirements.md
  - ../specs/transactions/amount-limits/specs/requirements.md
---

# Tratamento de erros da API

O frontend trata falhas da API pelo contrato estável `code`. O campo `message`
do backend não é texto de interface e não deve ser exibido ao usuário.

## Fonte da verdade

1. `../docs/integrations/errors.md`
2. Documentação completa do recurso em
   `../docs/integrations/<resource>/`
3. `.agents/skills/danfy-api-error-handling/SKILL.md`

Antes de integrar um endpoint, registre todos os códigos documentados para a
operação e defina a superfície, a mensagem e a recuperação de cada um.

## Módulo compartilhado

- `apiErrorCodes.ts`: catálogo central dos códigos aceitos.
- `parseApiError.ts`: valida a resposta Axios sem assumir payloads aninhados e classifica indisponibilidade de plataforma (`isPlatformServiceUnavailableError`).
- `resolveApiError.ts`: converte código, contexto e status em texto e recuperação.
- `queryRetry.ts`: política centralizada de retentativa para TanStack Query (`shouldRetryApiQuery`, `getApiQueryRetryDelay`) respeitando `Retry-After` em `503` e bloqueando retry imediato para `AGGREGATE_AMOUNT_OUT_OF_RANGE`.
- `applyApiFieldErrors.ts`: aplica `details.fields` em formulários React Hook Form.
- `showApiErrorToast.ts`: feedback complementar para ações não bloqueantes.
- `ApiErrorAlert.tsx`: erro persistente próximo ao formulário ou painel afetado.

## Uso

```tsx
const presentation = mutation.error
  ? resolveApiError(mutation.error, 'categories.create')
  : null

{
  presentation ? <ApiErrorAlert error={presentation} /> : null
}
```

Queries mostram o erro no painel e conectam `Tentar novamente` ao `refetch`.
Formulários permanecem abertos, preservam os valores e focam o primeiro campo
inválido. Ações rápidas como arquivar ou restaurar podem usar toast centralizado.
Conflitos que mudam o fluxo devem verificar o código exato, como
`CATEGORY_HAS_TRANSACTIONS`, nunca apenas o status `409`.

## Erros globais de plataforma

Falhas transversais da plataforma (geradas antes do roteamento, por
indisponibilidade temporária de infraestrutura ou por estouro de agregação)
valem para múltiplas rotas e têm `details: null`. O frontend decide pelo `code`
e nunca exibe `message`:

| `code` | Status | Título | Descrição | Recuperação |
| --- | --- | --- | --- | --- |
| `PAYLOAD_TOO_LARGE` | `413` | Conteúdo grande demais | Os dados enviados passam do limite permitido. Reduza o conteúdo e tente novamente. | `correct-fields` |
| `UNSUPPORTED_MEDIA_TYPE` | `415` | Não foi possível enviar estes dados | Atualize a página e tente novamente. | `retry` |
| `BAD_REQUEST` | `400` (malformada, antes do roteamento) | Não foi possível enviar estes dados | Atualize a página e tente novamente. | `retry` |
| `AGGREGATE_AMOUNT_OUT_OF_RANGE` | `422` | Não foi possível calcular os totais | A soma dos valores excede o limite suportado para exibição. Reduza ou remova lançamentos de valor muito alto. | `none` |
| `DATABASE_UNAVAILABLE` | `503` | Serviço temporariamente indisponível | Aguarde alguns instantes e tente novamente. Seus dados continuam nesta tela. | `retry` |
| `SERVICE_UNAVAILABLE` | `503` | Serviço temporariamente indisponível | Aguarde alguns instantes e tente novamente. Seus dados continuam nesta tela. | `retry` |

`PAYLOAD_TOO_LARGE` vive no bloco global do catálogo (não é mais um código de
avatar). O upload de avatar mantém a copy própria de `AVATAR_FILE_TOO_LARGE`
(5 MB) e de `UNSUPPORTED_AVATAR_FILE`.

### Limites de volume e agregação (`422`)

Dois códigos `422` (`details: null`) tratam limites de volume financeiro do backend sem jamais disparar logout nem expor texto técnico:

- **`ACCOUNT_AMOUNT_LIMIT_EXCEEDED` (`422`, bloco de transações):** retornado quando uma escrita (criação/edição/confirmação de transação, reajuste de saldo ou importação de NFC-e) levaria o volume acumulado da conta acima de `Number.MAX_SAFE_INTEGER`. Resolve para *"Limite de valores da conta atingido"* / *"Esta alteração ultrapassa o volume máximo suportado para a conta. Informe um valor menor ou escolha outra conta."* com `recovery: 'correct-fields'`. Exibido inline via `ApiErrorAlert`, mantendo o formulário/sheet aberto com todos os dados preenchidos preservados.
- **`AGGREGATE_AMOUNT_OUT_OF_RANGE` (`422`, bloco global):** retornado por leituras agregadas (`accounts.summary`, `transactions.list`, `budgets.overview` e cards do Dashboard) quando a soma entre contas excede a faixa segura. Resolve com `recovery: 'none'` (ocultando o botão *"Tentar novamente"* no `ApiErrorAlert`) e `shouldRetryApiQuery` retorna `false` imediatamente (zero retentativas automáticas no TanStack Query).

### `VALIDATION_ERROR` sem campos em contextos de leitura

`VALIDATION_ERROR` sem `details.fields` em contextos de leitura (`*.list`,
`*.detail`, `*.get`, `*.overview`, `accounts.summary`, `accounts.templates`,
`categories.metadata`, `auth.sessions.list`, `transactions.attachments.list`)
resolve para a copy de falha de carregamento do próprio contexto, e não para
"Corrija os campos destacados" (sem campos a destacar). Contextos de formulário
mantêm a copy de campos.

Exceção por contexto: em `auth.email-verification.confirm`, `VALIDATION_ERROR`
(token fora de 20–512 caracteres, normalmente link cortado ao copiar) resolve
para "Este link está incompleto" / "Abra o link inteiro que está no e-mail de
confirmação ou peça um novo e-mail." com recuperação `sign-in`, sem botão
"Tentar novamente". Token inválido, expirado ou usado mantêm suas copies.

## Indisponibilidade temporária da plataforma (sem resposta, 429 ou 5xx)

- **Classificação de plataforma vs. subsistemas (`isPlatformServiceUnavailableError`):**
  identifica toda falha que não diz nada sobre a sessão: sem resposta da API (fora do
  ar, deploy, internet do usuário), `429` ou `5xx` sem código específico de
  subsistema. Códigos `503` isolados de subsistemas
  (`SEFAZ_TEMPORARILY_UNAVAILABLE`, `AVATAR_UPLOAD_FAILED`,
  `EMAIL_VERIFICATION_STATE_UNAVAILABLE`, `PASSWORD_CHANGE_STATE_UNAVAILABLE`)
  mantêm suas copies próprias e **não** acionam a tela dedicada de
  indisponibilidade.
- **Política de retentativa (`queryRetry.ts` e `QueryProvider.tsx`):**
  - Em `422 AGGREGATE_AMOUNT_OUT_OF_RANGE`, `shouldRetryApiQuery` retorna
    `false` imediatamente (zero retentativas automáticas).
  - Em `503`, queries executam no máximo **1 retentativa automática**, com
    atraso `>= Retry-After` segundos (fallback de `5s` quando o header não
    estiver presente; sem auto-retry quando `Retry-After > 30s`).
  - `mutations.retry: false` garante zero retentativas automáticas em mutações:
    formulários, sheets e dialogs permanecem abertos preservando os dados
    digitados para novo envio manual.
  - `500 INTERNAL_SERVER_ERROR` mantém integralmente sua copy
    (`"Serviço indisponível no momento"`) e a política de retry/backoff anterior.
- **Superfície dedicada *in-place* (`ServiceUnavailableScreen`):**
  renderizada em `src/shared/components/organisms/ServiceUnavailableScreen.tsx`
  diretamente na URL atual (sem redirecionar para `/503` nem descartar query
  string) quando ocorre indisponibilidade de plataforma no boot da aplicação
  (`AppRoutes`) ou no callback OAuth (`AuthCallbackPage`). A tela não expõe
  detalhes técnicos (`503`, `DATABASE_UNAVAILABLE`, `message` do backend ou
  termos de banco/servidor) e respeita `Retry-After` em uma contagem regressiva
  antes de habilitar `"Tentar novamente"`. Em telas já carregadas, erros `503`
  continuam inline (`ApiErrorAlert`) para não perder contexto nem dados.

## Sessão encerrada por segurança

`POTENTIAL_SESSION_HIJACKING` (`401` no refresh) resolve para "Sua sessão foi
encerrada por segurança" / "Entre novamente para continuar." com recuperação
`sign-in`. Na prática o interceptor de `auth.api.ts` o trata antes de qualquer
superfície de erro: `logout('security')` grava um aviso inline na página de
sign-in ([DEC-AUTH-015](../auth/decisions/sign-in-notice-and-security-session-end.md)).
`INVALID_REFRESH_TOKEN` mantém a copy de sessão encerrada simples.

## Limites de entrada

Valores de URL acima dos limites do backend são tratados como inválidos antes da
requisição (ex.: `page > API_MAX_PAGE = 10000` de
`src/shared/config/pagination.ts` cai na primeira página), evitando `400`
previsível. Limites de campo de formulário — incluindo o teto monetário
compartilhado `MAX_MONETARY_AMOUNT_CENTS = 100_000_000_000` (R$ 1 bilhão) em
`src/shared/config/monetary.ts` para transações, saldo inicial de conta,
importação de NFC-e e delta de reajuste de saldo, além de `sortOrder <= 2147483647`
em categorias — são validados em Zod com mensagem em português.
