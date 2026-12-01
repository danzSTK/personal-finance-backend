---
area: fiscal-notes
type: spec-design
status: implemented
issue: 147
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../fiscal-notes/README.md
  - ../../../platform/ci-cd/continuous-delivery.md
---

# Technical Design — SEFAZ-PI (UF 22), SEFAZ BR Relay e Matriz Multi-UF

## 1. Visão Geral da Arquitetura

O repositório passa a conter um segundo pacote leve na raiz (`sefaz-relay/`), versionado em conjunto com `api/` e `docs/`, sem alterar o banco de dados PostgreSQL nem os endpoints públicos HTTP do módulo `fiscal-notes`.

```text
personal-finance-backend/
├── api/                          # NestJS API + Worker (Docker na VPS Oracle Ashburn/US)
├── sefaz-relay/                  # Mini API HTTP TypeScript / Node 24 (Vercel gru1 -> futuro AWS Lambda sa-east-1)
│   ├── api/
│   │   └── v1/
│   │       ├── sefaz-relay.ts    # Adaptador fino Vercel (POST /api/v1/sefaz-relay)
│   │       └── health.ts         # Adaptador fino Vercel (GET /api/v1/health)
│   ├── src/
│   │   ├── core/
│   │   │   ├── relay.contract.ts # Tipos Request/Response v1 e códigos de erro do relay
│   │   │   ├── relay.allowlist.ts# Mapeamento fechado UF + operação -> URL/método/headers SEFAZ
│   │   │   ├── relay.auth.ts     # Validação timing-safe de X-Relay-Secret
│   │   │   ├── relay.handler.ts  # Núcleo puro agnóstico de plataforma (Vercel / Lambda)
│   │   │   └── relay.http.ts     # Fetch com timeout, redirect:'error' e streaming cap de 1 MiB
│   │   └── index.ts
│   ├── test/
│   │   └── relay.handler.spec.ts # Testes unitários (Node test runner / Vitest / Jest leve)
│   ├── package.json
│   ├── tsconfig.json
│   └── vercel.json               # { "regions": ["gru1"] }
└── docs/
```

### Fluxo de Execução (Produção vs Desenvolvimento)

```mermaid
flowchart LR
    Client["App / Frontend"] -->|"POST /fiscal-notes/preview"| API["Danfy API (VPS EUA)"]
    API -->|"1. FiscalNoteInput.parse + mod-11"| CheckUF{"UF suportada?"}
    CheckUF -->|"Não"| MetricUF["fiscal_notes.unsupported_uf.total{uf}"] --> Err422["422 FISCAL_NOTE_UNSUPPORTED_UF"]
    CheckUF -->|"Sim (22 ou 23)"| Cache{"Redis Cache HIT?"}
    Cache -->|"HIT"| Resp["200 OK"]
    Cache -->|"MISS"| Guard["Circuit Breaker (por UF) + Rate Limit"]
    Guard --> Mode{"FISCAL_NOTES_BR_RELAY_URL configurada?"}
    Mode -->|"Sim (Produção VPS)"| Relay["sefaz-relay (Vercel gru1 / São Paulo)<br/>POST /api/v1/sefaz-relay<br/>X-Relay-Secret + X-Request-Id"]
    Mode -->|"Não (Dev local BR)"| Direct["Chamada direta à SEFAZ"]
    Relay -->|"UF 23"| CE["SEFAZ-CE (POST qrcodev2/v3)"]
    Relay -->|"UF 22"| PI["SEFAZ-PI (GET consultaInfoChave)"]
    Direct --> CE
    Direct --> PI
```

---

## 2. Contrato HTTP Versionado do `sefaz-relay` (`v1`)

### 2.1 `GET /api/v1/health`

Endpoint público leve (não requer segredo nem consulta SEFAZs externas), usado pela esteira `backend-cd.yml` para validar disponibilidade após o deploy do relay:

```json
{
  "ok": true,
  "service": "sefaz-relay",
  "protocolVersion": "v1",
  "region": "gru1",
  "supportedUfs": ["22", "23"]
}
```

### 2.2 `POST /api/v1/sefaz-relay`

#### Headers de Entrada
- `Content-Type: application/json`
- `X-Relay-Secret: <FISCAL_NOTES_BR_RELAY_SECRET>` (obrigatório; validado com `crypto.timingSafeEqual` sobre SHA-256 ou buffers de mesmo comprimento para não vazar tamanho).
- `X-Request-Id: <uuid>` (opcional; propagado pela Danfy API para correlação de logs).

#### Payloads Aceitos (Discriminated Union por `uf` + `operation`)

O Relay **nunca** aceita `url`, `host` ou `path` do cliente. Cada operação mapeia exclusivamente para constantes fixas internas:

1. **SEFAZ-CE (`uf: "23"`, `operation: "qrcode_v2"`):**
   ```json
   {
     "protocolVersion": "v1",
     "uf": "23",
     "operation": "qrcode_v2",
     "payload": {
       "chave_acesso": "23261003539462000250651030000760541443208780",
       "versao_qrcode": "2",
       "tipo_ambiente": "1",
       "identificador_csc": "1",
       "codigo_hash": "HASH",
       "dia_emissao": "15",
       "valor_total": "31.41",
       "dig_val": "DIGVAL"
     }
   }
   ```
   - Destino fixo: `POST http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev2/`
   - Campos de contingência (`dia_emissao`, `valor_total`, `dig_val`) são opcionais em conjunto (todos ou nenhum).

2. **SEFAZ-CE (`uf: "23"`, `operation: "qrcode_v3"`):**
   ```json
   {
     "protocolVersion": "v1",
     "uf": "23",
     "operation": "qrcode_v3",
     "payload": {
       "chave_acesso": "23261103539462000250651030000832639499160820",
       "versao_qrcode": "3",
       "tipo_ambiente": "1"
     }
   }
   ```
   - Destino fixo: `POST http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev3/`

3. **SEFAZ-PI (`uf: "22"`, `operation: "key_lookup"`):**
   ```json
   {
     "protocolVersion": "v1",
     "uf": "22",
     "operation": "key_lookup",
     "payload": {
       "accessKey": "22261163503007000499650170000488461261148860"
     }
   }
   ```
   - Destino fixo: `GET https://www.sefaz.pi.gov.br/nfce/api/consultaInfoChave?chave=<accessKey>&data=&total=`
   - Headers fixos para compatibilidade com a borda Azion da SEFAZ-PI (`User-Agent` padrão de navegador + `Accept: application/json, text/plain, */*` + `Accept-Language: pt-BR,pt;q=0.9`).

#### Envelope de Resposta do Relay (`application/json`)

O uso de um **envelope JSON explícito** garante distinção inequívoca entre falha do Relay e resposta/falha da SEFAZ:

1. **Sucesso de transporte (a SEFAZ respondeu HTTP 2xx, 4xx ou 5xx dentro do limite de 1 MiB):**
   - HTTP Status do Relay: **`200 OK`**
   ```json
   {
     "protocolVersion": "v1",
     "ok": true,
     "upstreamStatus": 200,
     "upstreamContentType": "application/json; charset=utf-8",
     "body": "<string bruta retornada pela SEFAZ>",
     "durationMs": 432,
     "region": "gru1"
   }
   ```
   > Por que o Relay retorna HTTP `200` mesmo quando `upstreamStatus` é `404` ou `503`?
   > Porque assim a Danfy API sabe com 100% de precisão que **o Relay funcionou** e que o `404` ou `503` veio da **SEFAZ** (`failureOrigin: 'sefaz'`), nunca confundindo um `502`/`503` da Vercel com um `502`/`503` da SEFAZ!

2. **Erro de transporte upstream (SEFAZ deu timeout, respondeu > 1 MiB ou falhou rede/TLS):**
   - HTTP Status do Relay: **`200 OK`** com `ok: false` e `failureOrigin: "sefaz"`
   ```json
   {
     "protocolVersion": "v1",
     "ok": false,
     "failureOrigin": "sefaz",
     "errorCode": "UPSTREAM_TIMEOUT | UPSTREAM_RESPONSE_TOO_LARGE | UPSTREAM_NETWORK_ERROR",
     "durationMs": 6002,
     "region": "gru1"
   }
   ```

3. **Erro do próprio Relay (autenticação, contrato ou erro interno da plataforma):**
   - `401 Unauthorized` — `{ "protocolVersion": "v1", "ok": false, "failureOrigin": "relay", "errorCode": "RELAY_UNAUTHORIZED" }`
   - `400 Bad Request` — `{ "protocolVersion": "v1", "ok": false, "failureOrigin": "relay", "errorCode": "RELAY_INVALID_REQUEST" }`
   - `405 Method Not Allowed` — `{ "protocolVersion": "v1", "ok": false, "failureOrigin": "relay", "errorCode": "RELAY_METHOD_NOT_ALLOWED" }`
   - `500 / 502 / 503 / 504` (ou erro de rede/timeout falando com o Relay) — classificado na API como `failureOrigin: "relay"`.

### 2.3 Limites, Segurança e Logs do `sefaz-relay`

- **Segredo obrigatório no boot/request:** se `FISCAL_NOTES_BR_RELAY_SECRET` não estiver definida (ou tiver < 32 caracteres) no ambiente do Relay, retorna `500 RELAY_NOT_CONFIGURED` (fail-closed — nunca opera aberto).
- **Hierarquia de Timeouts:**
  - Timeout interno do Relay para a SEFAZ: `RELAY_UPSTREAM_TIMEOUT_MS` (padrão `6000ms`, teto `8000ms`).
  - Timeout na Danfy API para chamar o Relay: `config.http.timeoutMs + FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS` (ex.: `7000ms + 2500ms = 9500ms` quando `timeoutMs` for `7000ms`, ou `RELAY_UPSTREAM_TIMEOUT_MS` configurado abaixo de `timeoutMs`). Regra clara: `upstreamTimeoutMs` do Relay (`6000ms`) < `timeoutMs` da API (`7000ms` + `2000ms` de folga para rede US↔BR = `9000ms`), mantendo a janela do probe lock do Circuit Breaker ajustada quando o relay estiver habilitado.
- **Limite de resposta:** leitura em streaming no Relay com teto rígido de **`1_048_576` bytes (1 MiB)** (idêntico à API), abortando o stream e retornando `UPSTREAM_RESPONSE_TOO_LARGE` imediatamente.
- **Zero-PII nos logs do Relay:** log JSON estruturado contendo apenas `{ event, requestId, uf, operation, upstreamStatus, errorCode, durationMs, region }` — **nunca** loga `accessKey` completa, `X-Relay-Secret`, body da SEFAZ ou headers sensíveis.
- **Proteção contra tamanho do request:** validar tamanho máximo do body recebido pelo Relay (`<= 4 KiB`), `redirect: 'error'` em toda chamada upstream.

---

## 3. Alterações na Danfy API (`api/`)

### 3.1 Configuração (`api/src/config/fiscal-notes.config.ts`)

Novas variáveis de ambiente opcionais:

| Variável | Obrigatória | Padrão | Validação Joi |
| --- | --- | --- | --- |
| `FISCAL_NOTES_SEFAZ_PI_BASE_URL` | Não | `https://www.sefaz.pi.gov.br` | URI `http`/`https` |
| `FISCAL_NOTES_BR_RELAY_URL` | Não | `undefined` (modo direto) | URI `http`/`https`; se preenchida, exige `FISCAL_NOTES_BR_RELAY_SECRET` |
| `FISCAL_NOTES_BR_RELAY_SECRET` | Não | `undefined` | String `>= 32` chars; se preenchida, exige `FISCAL_NOTES_BR_RELAY_URL` |
| `FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS` | Não | `2000` | Inteiro `500..5000` |

- Validação cruzada Joi (`.and('FISCAL_NOTES_BR_RELAY_URL', 'FISCAL_NOTES_BR_RELAY_SECRET')`): impede boot com relay parcialmente configurado.
- Em `FiscalNotesConfig`:
  ```ts
  sefazPi: { baseUrl: string };
  relay: {
    url: string | null;
    secret: string | null;
    timeoutOverheadMs: number;
  };
  ```
- Atualizar `.env.exemple` (com placeholders vazios/comentados para o relay e sem valores reais) e `api/src/config/fiscal-notes.config.spec.ts`.

### 3.2 Cliente Compartilhado de Transporte (`SefazRelayHttpClient`)

Novo componente em `api/src/modules/fiscal-notes/infrastructure/http/sefaz-relay.http-client.ts`:

- Método `isEnabled(): boolean` (`Boolean(config.relay.url && config.relay.secret)`).
- Método `execute(request: SefazRelayRequest): Promise<SefazRelayUpstreamResponse>`:
  - Lê o `requestId` atual do contexto de correlação da aplicação (ex.: `RequestContextService` / ALS existente em `shared/observability` — conferir implementação exata durante execução) e envia em `X-Request-Id`.
  - Envia `POST ${relayUrl}/api/v1/sefaz-relay` com `X-Relay-Secret`, `redirect: 'error'`, timeout `config.http.timeoutMs + config.relay.timeoutOverheadMs` e streaming limit de `1_048_576 + 16_384` bytes (1 MiB do body + folga de envelope JSON; e valida também `Buffer.byteLength(envelope.body, 'utf8') <= config.http.maxResponseBytes`).
  - Mapeamento determinístico de retorno:
    - Relay HTTP `401` ou `400` → lança **`SefazRelayMisconfiguredError`** (novo erro de aplicação, HTTP `503 SEFAZ_TEMPORARILY_UNAVAILABLE` para o cliente externo, mas internamente marcado com `failureOrigin = 'relay'` e `relayStatus = 401 | 400`, **sem retry**!).
    - Relay HTTP `5xx` ou erro de rede/timeout conectando ao Relay → lança `SefazTemporarilyUnavailableError` com `failureOrigin = 'relay'` e `httpStatus = relayStatus` (elegível a 1 retry).
    - Envelope `ok: false` (`failureOrigin: 'sefaz'`):
      - `UPSTREAM_TIMEOUT` → `SefazTimeoutError` (`failureOrigin = 'sefaz'`)
      - `UPSTREAM_RESPONSE_TOO_LARGE` → `FiscalNoteResponseTooLargeError` (sem retry)
      - `UPSTREAM_NETWORK_ERROR` → `SefazTemporarilyUnavailableError` (`failureOrigin = 'sefaz'`)
    - Envelope `ok: true` → devolve `{ status: upstreamStatus, contentType: upstreamContentType, body }`, e o client específico da UF (`SefazCeHttpClient` / `SefazPiHttpClient`) trata `200`, `404`, `5xx` exatamente como no modo direto!

### 3.3 Adaptação do `SefazCeHttpClient` (UF `23`)

- Injeta `SefazRelayHttpClient`.
- Quando `relayClient.isEnabled()` for `true`, envia `{ protocolVersion: 'v1', uf: '23', operation: effectiveChannel, payload }` via Relay (mantendo o mesmo `resolveEffectiveChannel`, retries para `502`/`503`/`504`/timeout/rede, limite de 1 MiB e validação de JSON `{ xml, erro }`).
- Quando `relayClient.isEnabled()` for `false`, mantém 100% o comportamento direto atual (`POST ${baseUrl}${endpointPath}`).

### 3.4 Novo Provider da SEFAZ-PI (UF `22`)

Novos arquivos sob `api/src/modules/fiscal-notes/infrastructure/providers/sefaz-pi/`:

1. **`sefaz-pi.http-client.ts`**:
   - Quando `relayClient.isEnabled()` for `true`, envia `{ protocolVersion: 'v1', uf: '22', operation: 'key_lookup', payload: { accessKey: input.accessKey } }`.
   - Quando `relayClient.isEnabled()` for `false` (dev local BR), faz `GET ${sefazPi.baseUrl}/nfce/api/consultaInfoChave?chave=${input.accessKey}&data=&total=` com headers compatíveis, `redirect: 'error'`, timeout `config.http.timeoutMs` e streaming cap de 1 MiB.
   - Tratamento de status HTTP da SEFAZ-PI:
     - `200` → parse JSON validando objeto com campos mínimos (`chaveNfe`, `abaNfeHtml`, `abaEmitenteHtml`, `abaProdutosServicosHtml`, `abaTotaisHtml`, `abaCobrancaHtml`).
     - `404` → parse defensivo do JSON (`{ error: "NFC-e não encontrada" }`) e lança **`FiscalNoteSefazNotFoundError`** (sem retry! erro de negócio).
     - `502`, `503`, `504` → retryável (1 retry com backoff) → `SefazTemporarilyUnavailableError(..., status, 'sefaz')`.
     - Outros `4xx`/`5xx` → não-retryável → `SefazTemporarilyUnavailableError(..., status, 'sefaz')`.

2. **`sefaz-pi.parser.ts`** (`parserVersion = 'sefaz-pi-json-v1'`):
   - Usa `cheerio` (já presente no projeto para `SefazCeHtmlParser`) apenas sobre as 5 abas não-PII:
     - **Status / Cancelamento:** se `payload.cancelado === true` ou se `payload.eventos` contiver evento de cancelamento/denegação (`cStat` ou descrição indicando cancelada/denegada), lança **`FiscalNoteCancelledOrDeniedError`**.
     - **Acesso / Metadados (`abaNfeHtml` + raiz JSON):**
       - `accessKey`: dígitos de `payload.chaveNfe` (validado contra `input.accessKey`).
       - `number`: `payload.numero` (fallback label `Número` em `abaNfeHtml`).
       - `series`: label `Série` em `abaNfeHtml`.
       - `issuedAt` / `issuedDate`: label `Data de Emissão` em `abaNfeHtml` (ex.: `26/11/2026 23:22:42-03:00` → respeita offset explícito ou aplica `-03:00` se ausente; `issuedDate` sempre no dia civil brasileiro `YYYY-MM-DD`).
       - `protocol`: `<input id="nProt">` ou label `Protocolo` em `abaNfeHtml` (opcional `string | null`).
       - `xmlVersion`: `payload.versao` (ex.: `"4.00"`).
       - `xsltVersion`: `null` (evita ler `abaCupomHtml`, que mistura informações adicionais com nome de atendente e bloco consumidor).
     - **Emitente (`abaEmitenteHtml`):**
       - `issuerName`: label `Nome / Razão Social` (fallback `Nome Fantasia`).
       - `issuerCnpj`: dígitos do label `CNPJ` (14 dígitos).
       - `issuerAddress`: composição limpa de `Endereço`, `Bairro / Distrito`, `Município` (removendo prefixo IBGE `^\d+\s*-\s*`), `UF`, `CEP` (ou `null` se vazio).
     - **Produtos (`abaProdutosServicosHtml`):**
       - Cada bloco `.toggle.box` fornece linha resumo (`Num.`, `Descrição`, `Qtd.`, `Unidade Comercial`, `Valor(R$)`).
       - Bloco irmão `#toggle<N>` fornece `Código do Produto` (`storeCode`, opcional) e `Valor unitário de comercialização` (`unitPrice`, com fallback `totalPrice / quantity` se ausente).
       - `position`: índice sequencial `1..N`.
       - `unit`: normalizado uppercase (`SEFAZ_CE_DEFAULT_UNIT` → renomear/reutilizar constante genérica `FISCAL_NOTE_DEFAULT_UNIT = 'UN'`).
     - **Totais (`abaTotaisHtml`):**
       - `grossAmountCents`: `Valor Total dos Produtos`.
       - `discountAmountCents`: `Valor Total dos Descontos` (default `0`).
       - `payableAmountCents`: `Valor Total da NFe` (fallback `Valor Total da Nota Fiscal` em `abaNfeHtml`).
       - `taxAmountCents`: `Valor Aproximado dos Tributos` (quando vazio → `0`).
       - Invariante de integridade: validar `items.length > 0`, valores finitos/não-negativos e coerência financeira (`grossAmountCents - discountAmountCents === payableAmountCents`, considerando `Outras Despesas Acessórias` / `Frete` caso > 0 — se `gross - discount + otherCharges !== payable`, lançar `FiscalNoteParseFailedError`).
     - **Pagamentos (`abaCobrancaHtml`):**
       - Cada `.toggle.box` extrai `Meio de Pagamento` (removendo prefixo numérico `^\d+\s*-\s*`, ex.: `4 - Cartão de Débito` → `Cartão de Débito`) e `Valor do Pagamento` (`amountCents`).
       - `changeAmountCents`: label `Troco` no bloco `.toggable` (vazio ou `0,00` → `null` quando vazio, ou centavos quando > 0).
     - **Zero-PII garantido:** `abaDestinatarioRemetenteHtml`, `abaInformacoesAdicionaisHtml` e `abaCupomHtml` **nunca** são parseados nem logados.

3. **`sefaz-pi.provider.ts`**:
   - Implementa `IFiscalNoteProvider` com `readonly uf = FiscalNoteSupportedUfs.PI` (`'22'`).
   - Registrado em `FiscalNotesModule` no array `FISCAL_NOTE_PROVIDERS_TOKEN` junto com `SefazCeProvider`.

4. **Domínio (`fiscal-notes.constants.ts` e `fiscal-note-input.vo.ts`)**:
   - Adicionar `PI: '22'` em `FiscalNoteSupportedUfs`.
   - Adicionar `SEFAZ_PI_ALLOWED_HOSTS = ['www.sefaz.pi.gov.br', 'sefaz.pi.gov.br', 'webas.sefaz.pi.gov.br']` em `FISCAL_NOTE_ALLOWED_HOSTS_BY_UF`.
   - Sem alteração de quebra em `FiscalNoteInput`: ele já suporta QR Code URL, payload pipe v2/v3 e chave de 44 dígitos para qualquer UF presente em `FISCAL_NOTE_SUPPORTED_UF_LIST`.

### 3.5 Observabilidade, Erros e Métricas (`FiscalNoteQueryService`)

1. **Nova métrica de demanda por UF não suportada:**
   - `FiscalNoteMetricNames.UNSUPPORTED_UF_TOTAL = 'fiscal_notes.unsupported_uf.total'`
   - Em `FiscalNoteQueryService.resolve()`, ao capturar `FiscalNoteUnsupportedUfError` (seja de `FiscalNoteInput.parse(rawInput)` ou ausência no registry), incrementa o contador com `{ uf: error.uf }` (somente código IBGE de 2 dígitos, Zero-PII) e relança `FiscalNoteUnsupportedUfError` (`422`).
   - *Detalhe:* `FiscalNoteUnsupportedUfError` já recebe `uf` no construtor — basta expor `readonly uf: string` nele para leitura tipada e segura.

2. **Observabilidade do Relay vs SEFAZ:**
   - Adicionar `readonly failureOrigin?: 'sefaz' | 'relay'` em `SefazTemporarilyUnavailableError` e `SefazTimeoutError`.
   - Criar `SefazRelayMisconfiguredError` (estende `ApplicationError` mapeando para HTTP `503 SEFAZ_TEMPORARILY_UNAVAILABLE` para o cliente externo, com `readonly relayStatus: number`).
   - Novo evento de log e alerta operacional:
     - `FiscalNoteLogEvents.FISCAL_NOTE_RELAY_MISCONFIGURED = 'FISCAL_NOTE_RELAY_MISCONFIGURED'`
     - `FiscalNoteAlertKeys.sefazRelayMisconfigured = () => 'fiscal-notes:relay:misconfigured'`
     - `FiscalNoteQueryOutcomes.RELAY_ERROR = 'relay_error'`
   - Comportamento em `FiscalNoteQueryService`:
     - **`SefazRelayMisconfiguredError` (`401`/`400` do Relay):**
       - Log `error` (`event: FISCAL_NOTE_RELAY_MISCONFIGURED`, `uf`, `channel`, `relayStatus`, `failureOrigin: 'relay'`, sem segredo e sem PII);
       - Alerta `CRITICAL` via `OperationalAlertService` (com deduplicação via `alertKey`);
       - **NÃO** chama `circuitBreaker.recordFailure(cbOptions)` (e se estava em `HALF_OPEN`, libera a sonda com `releaseProbe`), evitando abrir o circuit breaker da SEFAZ por uma falha de segredo local;
       - Registra métrica `fiscal_notes.sefaz.query.total` com `outcome: 'relay_error'`.
     - **Outras falhas com `failureOrigin === 'relay'` (ex.: Vercel 5xx/rede):**
       - Inclui `failureOrigin: 'relay'` e `httpStatus` no log `FISCAL_NOTE_SEFAZ_REQUEST_FAILED`, classifica como `outcome: 'relay_error'` e **conta** no circuit breaker para proteger a API de ficar insistindo contra um relay fora do ar.
     - **Falhas com `failureOrigin === 'sefaz'` (ou modo direto):**
       - 100% idêntico ao comportamento atual (`TIMEOUT`, `RESPONSE_TOO_LARGE`, `HTTP_ERROR`, `NETWORK_ERROR`), adicionando `failureOrigin: 'sefaz'` e `transport: 'relay' | 'direct'` nos logs estruturados para diagnóstico instantâneo.

---

## 4. Banco de Dados e Migrations

- **Nenhuma alteração de schema PostgreSQL é necessária.**
- `fiscal_notes.source_uf` (`char(2)`) já suporta `'22'` (PI) e qualquer UF IBGE futura.
- `fiscal_notes.parser_version` (`varchar(32)`) já suporta `'sefaz-pi-json-v1'`.
- `docs/database/schema.md` não sofre alteração.

---

## 5. Processo de CI/CD Controlado e Deploy do `sefaz-relay`

### 5.1 CI (`.github/workflows/backend-ci.yml`)

- Expandir `paths` de `pull_request` e `push` para incluir `"sefaz-relay/**"`.
- Adicionar job leve **`sefaz-relay-quality`** (Node 24, `working-directory: sefaz-relay`):
  - `npm ci`
  - `npm run format:check` / `npm run lint:check` (ou check de formatação/lint compatível)
  - `npm run typecheck`
  - `npm test` (testes unitários de auth timing-safe, allowlist, anti-SSRF, timeout, limite de 1 MiB, health e envelope de erro)

### 5.2 CD Controlado (`.github/workflows/backend-cd.yml`)

O deploy de produção do `sefaz-relay` **NÃO** usará auto-deploy por push da integração Git da Vercel. Em vez disso, ficará 100% acoplado ao mesmo gatilho de Release semântica (`on: release: types: [published]`) que já controla a API na VPS:

```text
Release vX.Y.Z publicada na main
  ├── build-and-scan (amd64 + arm64 + Trivy)
  │     └── publish-manifest (GHCR imutável)
  ├── deploy-sefaz-relay (Vercel gru1 — produção)
  │     ├── Valida tag vX.Y.Z
  │     ├── Executa testes do sefaz-relay
  │     ├── vercel deploy --prod (Pinned CLI, usando VERCEL_TOKEN / VERCEL_ORG_ID / VERCEL_PROJECT_ID)
  │     └── Valida GET <SEFAZ_RELAY_PRODUCTION_URL>/api/v1/health (retry + verifica supportedUfs)
  └── deploy-production (needs: [publish-manifest, deploy-sefaz-relay])
        └── Deploy da imagem imutável da API na VPS via Tailscale + /health/readiness + rollback
```

#### Garantias de Compatibilidade e Rollback

1. **Ordem segura (Expand-First):** `deploy-production` depende de `needs: [publish-manifest, deploy-sefaz-relay]`. O `sefaz-relay` sempre sobe **antes** da API nova. Se o deploy ou o `/api/v1/health` do relay falhar, o deploy da VPS **é abortado** antes de tocar na produção.
2. **Contrato v1 estritamente aditivo:** novas UFs são adicionadas ao `sefaz-relay` sem alterar nem remover UFs existentes. Logo:
   - API antiga + Relay novo = **100% compatível** (durante o roll-out e em caso de rollback da API na VPS).
   - API nova + Relay novo = **100% compatível**.
3. **Rollback independente do Relay:** caso uma versão do `sefaz-relay` apresente problema pós-deploy, basta promover o deployment anterior na Vercel (`vercel rollback` ou via painel Vercel) em segundos, sem mexer na VPS.
4. **Provisionamento inicial único (documentado no runbook):**
   - Criar projeto `danfy-sefaz-relay` na Vercel (região `gru1`, **sem** auto-deploy por Git push ou com Ignored Build Step bloqueando builds automáticos de Git).
   - Configurar `FISCAL_NOTES_BR_RELAY_SECRET` na Vercel (copiado do Bitwarden `Danfy Production`) e na VPS (`/opt/danfy/backend/.env` junto com `FISCAL_NOTES_BR_RELAY_URL`).
   - Configurar no GitHub Environment `production`:
     - Secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
     - Var: `SEFAZ_RELAY_PRODUCTION_URL` (ex.: `https://danfy-sefaz-relay.vercel.app`)

---

## 6. Matriz Viva de Compatibilidade dos 27 Estados

Será criada em `docs/fiscal-notes/reference/uf-support-matrix.md` seguindo o padrão `modular-documentation`:

- **Definição clara dos 4 Tiers (`A`, `B`, `C`, `D`)** em linguagem acessível e técnica.
- **Protocolo padronizado de diagnóstico por UF** (como testar um novo cupom: coleta, teste local BR, teste na VPS/Relay `gru1`, verificação de CAPTCHA server-side, chave pura vs QR Code completo, classificação de Tier).
- **Tabela completa das 27 UFs do Brasil** (código IBGE, sigla, estado, família/portal estimado, status atual, Tier, chave 44 dígitos vs QR Code, exige Relay BR, observações):
  - **CE (`23`)**: ✅ Suportado — Tier B (direto ou via Relay BR `gru1`, 264ms)
  - **PI (`22`)**: ✅ Suportado — Tier C/B (API JSON sem CAPTCHA + exige Relay BR `gru1`, 432ms)
  - **Demais 25 UFs**: `Não testado` (prontas para atualização progressiva conforme novas amostras reais forem coletadas + prioridade guiada pela métrica `fiscal_notes.unsupported_uf.total`).

---

## 7. Estratégia de Testes

1. **`sefaz-relay/` (testes unitários):**
   - Rejeição `401` (header ausente ou segredo inválido), `405` (método != POST), `500` (segredo ausente no ambiente), `400` (UF não suportada, operação inválida, chave != 44 dígitos, tentativa de injetar campos/URL).
   - Allowlist CE (`qrcode_v2` normal/contingência e `qrcode_v3`) e PI (`key_lookup`) montando exatamente as URLs fixas esperadas com `redirect: 'error'`.
   - Envelope `ok: true` propagando `upstreamStatus` (`200`, `404`, `503`) e body bruto.
   - Envelope `ok: false` para `UPSTREAM_TIMEOUT`, `UPSTREAM_RESPONSE_TOO_LARGE` (> 1 MiB em streaming) e `UPSTREAM_NETWORK_ERROR`.
   - Endpoint `GET /api/v1/health`.
2. **`api/` — Unitários (`npm test`):**
   - `fiscal-notes.config.spec.ts`: novas envs (`SEFAZ_PI_BASE_URL`, `BR_RELAY_URL`, `BR_RELAY_SECRET`, `BR_RELAY_TIMEOUT_OVERHEAD_MS`) + falha no Joi quando apenas uma entre URL/SECRET estiver presente.
   - `fiscal-note-input.vo.spec.ts`: aceitação de UF `22` (QR Code URL v2/v3, pipe payload, 44 dígitos, allowlist de hosts PI e `unknownQrHost`).
   - `sefaz-relay.http-client.spec.ts`: envio de `X-Relay-Secret` + `X-Request-Id`, mapeamento de `401`/`400` → `SefazRelayMisconfiguredError`, `5xx` → `failureOrigin: 'relay'`, `UPSTREAM_TIMEOUT` → `SefazTimeoutError`, `UPSTREAM_RESPONSE_TOO_LARGE` → `FiscalNoteResponseTooLargeError`, `ok: true` → status/body.
   - `sefaz-ce.http-client.spec.ts`: modo direto vs modo Relay BR.
   - `sefaz-pi.http-client.spec.ts`: modo direto vs modo Relay BR, `404` → `FiscalNoteSefazNotFoundError`, retries em `502`/`503`/`504`, `4xx` sem retry.
   - `sefaz-pi.parser.spec.ts`: fixture sanitizada baseada na estrutura real da SEFAZ-PI (itens múltiplos, descontos, quantidade fracionada, `taxAmountCents = 0` quando vazio, pagamento com prefixo numérico `4 - Cartão de Débito`, `cancelado: true` → `FiscalNoteCancelledOrDeniedError`, Zero-PII comprovado garantindo que dados colocados em `abaDestinatarioRemetenteHtml` e `abaInformacoesAdicionaisHtml` jamais aparecem na saída).
   - `fiscal-note-query.service.spec.ts`: roteamento para UF `22`, métrica `fiscal_notes.unsupported_uf.total{uf}`, tratamento de `SefazRelayMisconfiguredError` (alerta `CRITICAL`, sem `recordFailure`, com `releaseProbe` se `HALF_OPEN`), logs com `failureOrigin`.
3. **`api/` — E2E (`npm run test:e2e`):**
   - Estender `api/test/fiscal-notes.e2e-spec.ts` com fluxo completo `preview` + `import` para uma NFC-e da UF `22` (PI) com provider mockado e validação de erro `422` para UF não suportada.
4. **`api/` — Integração (`test/fiscal-notes.integration-spec.ts`):**
   - Validar persistência real em PostgreSQL de uma `FiscalNote` com `source_uf = '22'` e `parser_version = 'sefaz-pi-json-v1'`, e isolamento do circuit breaker Redis entre `uf = '23'` e `uf = '22'` (abrir CB da UF `22` não afeta UF `23`).
5. **Validação ao vivo pós-implementação:**
   - Subir o `sefaz-relay` em `gru1` (Vercel) com o segredo real do Bitwarden e testar ponta a ponta a partir da VPS (`danfy-oracle-machine`) para CE (`23`) e PI (`22`), confirmando `200 OK`, `401` sem segredo e `400` para UF inválida.

---

## 8. Impacto na Documentação (Obrigatório)

A entrega deve criar/atualizar de forma completa e navegável:

1. **Nova documentação dedicada do Relay BR:**
   - `docs/fiscal-notes/decisions/sefaz-br-relay-architecture.md` — ADR do `sefaz-relay`, por que todas as UFs saem pelo relay em produção, segurança anti-SSRF, escolha inicial Vercel `gru1` e caminho de migração para AWS Lambda `sa-east-1` (`#148`).
   - `docs/fiscal-notes/reference/sefaz-relay-contract-and-operations.md` — Contrato completo `/api/v1/sefaz-relay` e `/api/v1/health`, variáveis de ambiente, gerenciamento de segredos no Bitwarden (`danfy-finance-dev` e `Danfy Production`), observabilidade (`failureOrigin`, `X-Request-Id`), processo passo a passo de deploy controlado via `backend-cd.yml`, setup inicial da Vercel (desativando auto-deploy por push), adição de novas UFs e procedimento de rollback.
2. **Nova Matriz Viva das 27 UFs:**
   - `docs/fiscal-notes/reference/uf-support-matrix.md` — Tiers `A`/`B`/`C`/`D`, protocolo de diagnóstico e tabela das 27 UFs inaugurada com CE (`23`) e PI (`22`).
3. **Atualização da documentação viva existente:**
   - `docs/fiscal-notes/README.md` (indexando os novos docs e atualizando o escopo para CE + PI).
   - `docs/fiscal-notes/concepts/input-and-provider-strategy.md` (UF `22`, hosts permitidos do PI, `SefazPiProvider`, transporte via `SefazRelayHttpClient`).
   - `docs/fiscal-notes/flows/preview-and-resilience.md` (fluxo com Relay BR, `failureOrigin`, `FISCAL_NOTE_RELAY_MISCONFIGURED`, métrica `fiscal_notes.unsupported_uf.total`).
   - `docs/fiscal-notes/reference/http-and-error-contracts.md` (UF `22` suportada).
   - `docs/integrations/fiscal-notes/README.md` e `docs/integrations/errors.md` (escopo atualizado para CE `23` e PI `22`).
   - `docs/configuration.md` (novas variáveis `FISCAL_NOTES_SEFAZ_PI_BASE_URL`, `FISCAL_NOTES_BR_RELAY_URL`, `FISCAL_NOTES_BR_RELAY_SECRET`, `FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS`).
   - `docs/platform/ci-cd/continuous-integration.md` e `docs/platform/ci-cd/continuous-delivery.md` (novo job `sefaz-relay-quality` na CI e novo job `deploy-sefaz-relay` antes do `deploy-production` no CD, além das secrets/vars de GitHub Actions necessárias).
   - `docs/deploy.md` (referência ao `sefaz-relay` e variáveis de produção na VPS).
   - `docs/tests/e2e/fiscal-notes.md` e `docs/tests/integration/fiscal-notes.md` (novos cenários de UF `22` e isolamento de CB por UF).
   - `api/src/modules/fiscal-notes/AGENTS.md` e `sefaz-relay/README.md`.
