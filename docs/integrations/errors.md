---
area: platform
type: integration
status: current
related:
  - ../errors/README.md
  - ../specs/platform/http-client-error-handling/specs/requirements.md
---

# Error Contract

Todos os erros HTTP da API devem seguir um formato previsível para o frontend.

Para o padrão interno de implementação, leia [Platform Error Handling](../errors/README.md).

```json
{
  "statusCode": 409,
  "code": "ACCOUNT_ARCHIVED",
  "message": "Archived account cannot be updated.",
  "path": "/accounts/5f6b18c6-1fd9-4e8f-99a8-4a7b65ef56e2",
  "timestamp": "2026-06-08T12:00:00.000Z",
  "details": null
}
```

## Campos

| Campo        | Tipo             | Uso                                   |
| ------------ | ---------------- | ------------------------------------- |
| `statusCode` | `number`         | Status HTTP da resposta               |
| `code`       | `string`         | Código estável para regra de frontend |
| `message`    | `string`         | Mensagem humana de fallback           |
| `path`       | `string`         | Path da requisição                    |
| `timestamp`  | `string`         | Data ISO do erro                      |
| `details`    | `object \| null` | Contexto estruturado quando existir   |

O frontend deve tomar decisão pelo `code`, não pelo `message`.

## Validation Error

Erros de DTO usam `VALIDATION_ERROR`.

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Request validation failed.",
  "path": "/accounts",
  "timestamp": "2026-06-08T12:00:00.000Z",
  "details": {
    "fields": [
      {
        "field": "name",
        "messages": ["name must be longer than or equal to 3 characters"]
      }
    ]
  }
}
```

## Códigos Globais

| Code                           | Status | Quando                                                    |
| ------------------------------ | -----: | --------------------------------------------------------- |
| `VALIDATION_ERROR`             |  `400` | Body/query/params falham na validação de DTO              |
| `UNAUTHORIZED`                 |  `401` | Guard/autenticação rejeitou uma request sem sessão válida |
| `TOO_MANY_REQUESTS`            |  `429` | Throttling rejeitou requests acima do limite da rota      |
| `PASSWORD_BYTE_LIMIT_EXCEEDED` |  `400` | Defesa interna rejeitou senha acima de 72 bytes UTF-8     |
| `INTERNAL_SERVER_ERROR`        |  `500` | Erro inesperado; mensagem interna não é exposta           |
| `PAYLOAD_TOO_LARGE`            |  `413` | Corpo da request acima do limite do parser, rejeitado antes do roteamento |
| `UNSUPPORTED_MEDIA_TYPE`       |  `415` | Charset do `Content-Type` ou `Content-Encoding` não suportado, rejeitado antes do roteamento |
| `BAD_REQUEST`                  |  `400` | Request malformada rejeitada antes do roteamento; também fallback de `4xx` sem código específico |
| `DATABASE_UNAVAILABLE`         |  `503` | PostgreSQL indisponível (conexão recusada, timeout de conexão, conexão encerrada); mensagem fixa `Service temporarily unavailable.`, header `Retry-After: 5`, `details: null` |
| `AGGREGATE_AMOUNT_OUT_OF_RANGE` |  `422` | Soma agregada (resumo de contas, resumo da listagem de transações, visão/limites de orçamentos) fora da faixa de inteiro seguro; `details: null`. Não é falha interna: não há retry útil, o usuário precisa reduzir/remover lançamentos |
| `SERVICE_UNAVAILABLE`          |  `503` | `ServiceUnavailableException` (ex.: `GET /health/readiness` com dependência fora devolve o corpo próprio da readiness, não este envelope) |

`DATABASE_UNAVAILABLE` é transitório: o frontend deve exibir uma mensagem de indisponibilidade temporária (sem detalhes técnicos) e permitir **tentar novamente** (por ação do usuário ou retry com espera de ao menos `Retry-After` segundos). Não trate como erro de validação nem descarte o formulário preenchido. Erro de query lenta (`statement_timeout`) não usa este código e continua `500 INTERNAL_SERVER_ERROR`.

Erros `413`, `415` e `400` gerados antes do roteamento usam mensagem fixa (`Request body is too large.`, `Unsupported request body encoding or charset.`, `Malformed request.`) e `details: null`, valem para rotas existentes e inexistentes e não são falhas internas. Outros `4xx` expostos pelo parser usam o nome do `HttpStatus` em `UPPER_SNAKE_CASE` como `code`. Trate como erro de cliente: não reenvie a mesma request sem alterá-la.

## Auth And Sessions

| Code                                      | Status | Quando                                                                  |
| ----------------------------------------- | -----: | ----------------------------------------------------------------------- |
| `AUTH_PROVIDER_ALREADY_LINKED`            |  `409` | Usuário já possui provider de auth daquele tipo                         |
| `AUTH_PROVIDER_LINKED_TO_ANOTHER_USER`    |  `409` | Identificador do provider já pertence a outro usuário                   |
| `ACCOUNT_LINK_REQUIRED`                   |  `409` | Login Google com e-mail que já pertence a uma conta sem o Google vinculado (no callback vira redirect `account_link_required`) |
| `GOOGLE_EMAIL_NOT_VERIFIED`               |  `403` | Login Google sem e-mail verificado em identidade ainda não vinculada (no callback vira redirect `google_email_not_verified`) |
| `INVALID_ACCESS_TOKEN`                    |  `401` | Access token ausente, inválido ou inconsistente                         |
| `INVALID_REFRESH_TOKEN`                   |  `401` | Refresh token ausente, inválido, expirado, revogado por logout ou inconsistente |
| `POTENTIAL_SESSION_HIJACKING`             |  `401` | Refresh token já rotacionado reapresentado (replay); o backend revoga todas as sessões e invalida os access tokens |
| `SESSION_NOT_FOUND`                       |  `404` | Sessão solicitada não existe para o usuário                             |
| `CURRENT_PASSWORD_INVALID`                |  `403` | Senha atual informada na alteração não confere                          |
| `NEW_PASSWORD_MUST_DIFFER`                |  `400` | Nova senha é igual à senha atual                                        |
| `PASSWORD_CHANGE_EMAIL_PROVIDER_REQUIRED` |  `409` | Conta não possui provider local de e-mail/senha                         |
| `PASSWORD_CHANGE_BLOCKED`                 |  `429` | Falhas de senha atual iniciaram ou mantêm bloqueio ativo                |
| `PASSWORD_CHANGE_COOLDOWN_ACTIVE`         |  `429` | Nova alteração foi solicitada durante o cooldown                        |
| `PASSWORD_CHANGE_DAILY_LIMIT_EXCEEDED`    |  `429` | Limite de alterações concluídas na janela foi atingido                  |
| `PASSWORD_CHANGE_OPERATION_PENDING`       |  `429` | Outra mutação de senha está em andamento                                |
| `PASSWORD_CHANGE_COST_LIMITED`            |  `429` | Limite técnico por sessão ou IP foi excedido                            |
| `PASSWORD_CHANGE_STATE_UNAVAILABLE`       |  `503` | Estado operacional de segurança não pôde ser carregado                  |
| `EMAIL_VERIFICATION_COOLDOWN_ACTIVE`      |  `429` | Cooldown exponencial do reenvio de verificação ainda está ativo         |
| `EMAIL_VERIFICATION_DAILY_LIMIT_EXCEEDED` |  `429` | Limite de 5 resends manuais na janela móvel de 24 horas foi atingido    |
| `EMAIL_VERIFICATION_OPERATION_PENDING`    |  `429` | Outra mutação de reenvio está em andamento                              |
| `EMAIL_VERIFICATION_REQUIRED`             |  `403` | Usuário autenticado ainda precisa confirmar e-mail; inclui vincular provider e trocar senha |
| `EMAIL_VERIFICATION_STATE_UNAVAILABLE`    |  `503` | Estado operacional do reenvio não pôde ser carregado                    |
| `EMAIL_VERIFICATION_TOKEN_EXPIRED`        |  `410` | Token de confirmação de e-mail expirou                                  |
| `EMAIL_VERIFICATION_TOKEN_INVALID`        |  `400` | Token de confirmação de e-mail inválido                                 |
| `EMAIL_VERIFICATION_USER_BLOCKED`         |  `409` | Usuário bloqueado tentou confirmar e-mail                               |

## Users

| Code                        | Status | Quando                                                               |
| --------------------------- | -----: | -------------------------------------------------------------------- |
| `AVATAR_FILE_TOO_LARGE`     |  `413` | Imagem excede o limite de 5 MB                                       |
| `AVATAR_UPLOAD_FAILED`      |  `503` | Object Storage não concluiu o upload                                 |
| `INVALID_AVATAR_IMAGE`      |  `422` | Bytes possuem formato aceito, mas a imagem não pode ser decodificada |
| `INVALID_USERNAME_FORMAT`   |  `400` | Username viola regra do value object                                 |
| `UNSUPPORTED_AVATAR_FILE`   |  `415` | Assinatura dos bytes não corresponde a um formato aceito             |
| `USER_EMAIL_ALREADY_EXISTS` |  `409` | Email já está registrado                                             |
| `USERNAME_ALREADY_EXISTS`   |  `409` | Username já está registrado                                          |
| `USER_NOT_FOUND`            |  `404` | Usuário esperado não existe                                          |
| `USER_UPDATE_INPUT_VOID`    |  `400` | PATCH de perfil não informou nenhum campo editável                   |
| `INVALID_USER`              |  `400` | Nome ou outro dado simples do usuário viola uma regra de domínio     |

## Accounts

| Code                                 | Status | Quando                                                  |
| ------------------------------------ | -----: | ------------------------------------------------------- |
| `ACCOUNT_ALREADY_DEFAULT`            |  `409` | Account já é default                                    |
| `ACCOUNT_ARCHIVED`                   |  `409` | Operação comum não é permitida em account arquivada     |
| `ACCOUNT_ARCHIVED_MUTATION`          |  `409` | Domínio bloqueou alteração em account arquivada         |
| `ACCOUNT_CANNOT_BE_ARCHIVED`         |  `409` | Account não pode ser arquivada, por exemplo default     |
| `ACCOUNT_CANNOT_BE_DEFAULT`          |  `409` | Account não pode virar default, por exemplo arquivada   |
| `ACCOUNT_HAS_SCHEDULED_TRANSACTIONS` |  `409` | Account possui ações/transações futuras agendadas       |
| `ACCOUNT_MUST_REMAIN_ACTIVE`         |  `409` | Arquivamento deixaria o usuário sem account ativa       |
| `ACCOUNT_NOT_ARCHIVED`               |  `409` | Tentativa de desarquivar account que não está arquivada |
| `ACCOUNT_NOT_FOUND`                  |  `404` | Account não existe ou não pertence ao usuário           |
| `ACCOUNT_TEMPLATE_NOT_FOUND`         |  `404` | Template não existe, está inativo ou não é selecionável pelo usuário |
| `ACCOUNT_UPDATE_EMPTY`               |  `409` | PATCH não trouxe nenhum campo editável                  |
| `INVALID_ACCOUNT`                    |  `400` | Campo estrutural/visual da account é inválido, incluindo `initialBalanceCents` fora de `0..100000000000` |
| `INVALID_ACCOUNT_TEMPLATE`           |  `400` | Estado ou metadata de template viola o domínio          |
| `INVALID_ACCOUNT_NAME`               |  `400` | Nome da account é inválido                              |

## Categories

| Code                                   | Status | Quando                                                         |
| -------------------------------------- | -----: | -------------------------------------------------------------- |
| `CATEGORY_HAS_BUDGETS`                 |  `409` | `DELETE /categories/:id` bloqueado porque a categoria possui orçamentos vinculados (`details: { budgetsCount }`) |
| `CATEGORY_HAS_TRANSACTIONS`            |  `409` | Categoria tem transações e precisa de merge antes do delete    |
| `CATEGORY_INVALID_LIST_QUERY`          |  `400` | Filtros/paginação da listagem são inválidos                    |
| `CATEGORY_INVALID_MERGE`               |  `409` | Merge/delete com categoria alvo inválida                       |
| `CATEGORY_MERGE_BUDGET_CONFLICT`       |  `409` | `delete-with-merge` bloqueado porque origem e destino já possuem orçamento no mesmo `yearMonth` (`details: { conflictingYearMonths }`) |
| `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED` |  `409` | `delete-with-merge` bloqueado porque mover orçamento violaria `sum(childrenLimits) <= parentLimit` no destino (`details: { conflicts }`) |
| `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`  |  `409` | `PATCH /categories/:id` (mudança de `parentId`) bloqueado porque excederia o limite da nova categoria pai (`details: { conflicts }`) |
| `CATEGORY_NAME_ALREADY_EXISTS`         |  `409` | Já existe categoria ativa com mesmo nome normalizado e tipo    |
| `CATEGORY_NOT_FOUND`                   |  `404` | Categoria não existe, não pertence ao usuário ou não é visível |
| `CATEGORY_NOT_MANAGEABLE`              |  `409` | Categoria de sistema/técnica/arquivada não aceita essa ação    |
| `CATEGORY_UPDATE_EMPTY`                |  `409` | PATCH não trouxe nenhum campo editável                         |
| `INVALID_CATEGORY`                     |  `400` | Campo de categoria viola regra de domínio                      |
| `TECHNICAL_CATEGORY_CANNOT_BE_CREATED` |  `400` | Frontend tentou criar categoria técnica manualmente            |

## Budgets

| Code | Status | Quando |
| --- | ---: | --- |
| `INVALID_BUDGET` | `400` | `yearMonth` fora de `YYYY-MM` (ano `1000`–`9999`) ou `limitCents` fora de `1..MAX_SAFE_INTEGER` |
| `BUDGET_COPY_SAME_MONTH` | `400` | `sourceYearMonth === targetYearMonth` em `POST /budgets/copy` |
| `BUDGET_NOT_FOUND` | `404` | Orçamento inexistente ou pertencente a outro usuário |
| `BUDGET_CATEGORY_NOT_FOUND` | `404` | `categoryId` inexistente ou pertencente a outro usuário |
| `BUDGET_ALREADY_EXISTS` | `409` | Já existe orçamento para `(userId, categoryId, yearMonth)` |
| `BUDGET_CATEGORY_INELIGIBLE` | `409` | Categoria não é `EXPENSE` gerenciável (`INCOME`, `INVESTMENT`, `TRANSFER`, `ADJUSTMENT` ou `isSystem = true`) |
| `BUDGET_CATEGORY_ARCHIVED` | `409` | Tentativa de criar (`POST /budgets`) ou atualizar (`PATCH /budgets/:id`) orçamento em categoria arquivada |
| `BUDGET_PARENT_LIMIT_EXCEEDED` | `409` | Criar/aumentar orçamento de subcategoria excederia `limitCents` da categoria pai no mesmo mês (`details: { parentCategoryId, parentLimitCents, currentChildrenSumCents, requestedLimitCents, availableForChildrenCents }`) |
| `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM` | `409` | Criar/reduzir orçamento de categoria pai para valor abaixo da soma das subcategorias orçadas no mesmo mês (`details: { childrenSumCents, requestedLimitCents, deficitCents }`) |

## Transactions

| Code                                   | Status | Quando                                                           |
| -------------------------------------- | -----: | ---------------------------------------------------------------- |
| `ACCOUNT_AMOUNT_LIMIT_EXCEEDED`        |  `422` | A escrita levaria `saldo inicial + soma dos lançamentos` da account (origem ou destino) acima de `Number.MAX_SAFE_INTEGER`; nada é persistido, `details: null` |
| `BALANCE_ADJUSTMENT_NO_DIFFERENCE`     |  `409` | Saldo atual da account já corresponde ao `targetBalanceCents`    |
| `INVALID_TRANSACTION`                  |  `400` | Campos violam invariantes do domínio de transactions             |
| `TRANSACTION_ACCOUNT_UNAVAILABLE`      |  `409` | Account não existe, está arquivada ou não pode ser usada         |
| `TRANSACTION_ALREADY_EFFECTIVE`        |  `409` | Tentativa de confirmar transaction já efetivada                  |
| `TRANSACTION_CANNOT_DELETE_TRANSFER`   |  `409` | Frontend tentou deletar `TRANSFER`, que deve ser revertida       |
| `TRANSACTION_CATEGORY_INCOMPATIBLE`    |  `400` | Category não é compatível com o type da transaction              |
| `TRANSACTION_CATEGORY_UNAVAILABLE`     |  `409` | Category não existe, está arquivada ou não pode ser usada        |
| `TRANSACTION_INVALID_STATE_TRANSITION` |  `409` | Transição de estado inválida, como confirmar estado incompatível |
| `TRANSACTION_NOT_FOUND`                |  `404` | Transaction não existe, foi deletada ou não pertence ao usuário  |
| `TRANSACTION_UPDATE_EMPTY`             |  `409` | PATCH não trouxe nenhum campo editável                           |
| `TRANSACTION_ATTACHMENT_FILES_EMPTY`            | `400` | Nenhum arquivo foi informado para upload de anexo            |
| `TRANSACTION_TYPE_DOES_NOT_SUPPORT_ATTACHMENTS` | `409` | Tipo de transação (`TRANSFER` ou `ADJUSTMENT`) não aceita anexos ou a transação possui anexos ativos ao tentar converter de tipo |
| `TRANSACTION_ATTACHMENT_LIMIT_EXCEEDED`         | `409` | Transação atingiu o teto máximo de 3 anexos ativos           |
| `TRANSACTION_ATTACHMENT_NOT_FOUND`              | `404` | Anexo não existe ou não pertence a esta transação            |
| `INVALID_ATTACHMENT_POSITION`                   | `400` | Reordenação enviou posições fora de 0..N-1 ou duplicadas     |
| `UNSUPPORTED_ATTACHMENT_FILE`                   | `415` | Formato real não é PNG, JPEG ou WebP                         |
| `ATTACHMENT_FILE_TOO_LARGE`                     | `413` | Arquivo do anexo excede o limite máximo de 5 MB              |
| `ATTACHMENT_DIMENSIONS_EXCEEDED`                | `422` | Resolução da imagem excede o teto de 60 Megapixels           |

## Fiscal Notes

| Code | Status | Quando |
| --- | ---: | --- |
| `FISCAL_NOTE_INVALID_INPUT` | `400` | Entrada vazia, `> 1024` chars, URL não HTTP/HTTPS, parâmetro `p` ausente/malformado, chave != 44 dígitos, modelo != `65`, DV mod-11 inválido ou faixas inválidas na listagem (`issuedFrom > issuedTo` ou `minAmountCents > maxAmountCents`) |
| `INVALID_FISCAL_NOTE` | `400` | Violação de invariante de domínio em `FiscalNote`, `FiscalNoteItem` ou `FiscalNotePayment` |
| `FISCAL_NOTE_NOT_FOUND` | `404` | Nota fiscal inexistente, soft-deletada ou de outro usuário em `GET /fiscal-notes/:id`, ou transação sem nota fiscal ativa em `GET`/`DELETE /transactions/:id/fiscal-note` |
| `FISCAL_NOTE_SEFAZ_NOT_FOUND` | `404` | SEFAZ (CE ou PI) retornou erro de nota inexistente ou QR Code inválido |
| `FISCAL_NOTE_ALREADY_IMPORTED` | `409` | Usuário já possui `FiscalNote` ativa com a mesma `accessKey` (`details: { existingTransactionId, existingFiscalNoteId }`) |
| `TRANSACTION_ALREADY_HAS_FISCAL_NOTE` | `409` | Transação já possui `FiscalNote` ativa vinculada (`details: { existingFiscalNoteId }`) |
| `TRANSACTION_TYPE_DOES_NOT_SUPPORT_FISCAL_NOTE` | `409` | Tentativa de vincular nota a transação não-`EXPENSE` ou de mudar `type` de uma transação com nota ativa |
| `FISCAL_NOTE_UNSUPPORTED_UF` | `422` | UF extraída da chave não é suportada (apenas `22` PI e `23` CE) |
| `FISCAL_NOTE_HOMOLOGATION_NOT_ALLOWED` | `422` | Nota emitida em ambiente de homologação (`ambiente = 2`) |
| `FISCAL_NOTE_CANCELLED_OR_DENIED` | `422` | Nota cancelada ou denegada segundo retorno da SEFAZ |
| `FISCAL_NOTE_RATE_LIMIT_EXCEEDED` | `429` | Usuário excedeu cota SEFAZ em cache miss (`5/1m` ou `30/1h`; respeitar `Retry-After` e `details.retryAfterSeconds`) |
| `FISCAL_NOTE_PARSE_FAILED` | `502` | Resposta inesperada da SEFAZ, HTML quebrado ou falha de integridade pós-parsing |
| `FISCAL_NOTE_RESPONSE_TOO_LARGE` | `502` | Resposta HTTP da SEFAZ excedeu o limite rígido de 1 MB |
| `SEFAZ_TEMPORARILY_UNAVAILABLE` | `503` | Circuit Breaker `OPEN`, cota global por UF excedida, falha/5xx da SEFAZ ou indisponibilidade do transporte regional (relay) (respeitar `Retry-After` e `details.retryAfterSeconds` quando presentes; em misconfiguração interna do relay ambos podem estar ausentes e o cliente deve apenas tentar novamente mais tarde) |
| `SEFAZ_TIMEOUT` | `504` | Timeout HTTP na SEFAZ após tentativa inicial e 1 retry |

## Regras Para O Frontend

- Use `code` para decidir UI, fallback e mensagens específicas.
- Use `details.fields` para destacar campos inválidos em formulários.
- Não dependa de texto exato em `message`.
- Para `401`, tente refresh/session flow quando aplicável.
- Para `409`, trate como conflito de regra de negócio, não como falha técnica.
- Para erros `429` ou `503` que retornem espera explícita (alteração de senha, reenvio de verificação, `FISCAL_NOTE_RATE_LIMIT_EXCEEDED` e `SEFAZ_TEMPORARILY_UNAVAILABLE`), respeite o header `Retry-After` ou
  `details.retryAfterSeconds`; ambos usam segundos inteiros.
