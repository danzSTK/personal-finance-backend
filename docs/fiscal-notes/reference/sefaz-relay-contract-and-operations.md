---
area: fiscal-notes
type: reference
status: current
related:
  - ../decisions/sefaz-br-relay-architecture.md
  - ../flows/preview-and-resilience.md
  - ../concepts/input-and-provider-strategy.md
  - ./uf-support-matrix.md
  - ./http-and-error-contracts.md
  - ../../configuration.md
  - ../../deploy.md
  - ../../platform/ci-cd/continuous-delivery.md
  - ../../platform/ci-cd/continuous-integration.md
  - ../../platform/observability/README.md
  - ../../../sefaz-relay/README.md
---

# SEFAZ Relay: Contrato e Operação

Referência do micro-serviço `sefaz-relay/` (Vercel `gru1`, São Paulo) e do transporte opcional `SefazRelayHttpClient` da Danfy API. A motivação está em [SEFAZ BR Relay Architecture](../decisions/sefaz-br-relay-architecture.md); o fluxo de consulta, em [Preview and Resilience](../flows/preview-and-resilience.md). Em divergência, o código (`sefaz-relay/src/core/` e `api/src/modules/fiscal-notes/infrastructure/http/`) é a fonte de verdade.

```text
App/Frontend -> Danfy API (VPS Ashburn/EUA) -> sefaz-relay (Vercel gru1) -> SEFAZ-CE (23) | SEFAZ-PI (22)
                      \__ sem relay configurado (dev local no Brasil): chamada direta à SEFAZ
```

## 1. Contrato HTTP `v1`

### `GET /api/v1/health`

Público, sem segredo e sem chamadas externas. Aceita `GET` e `HEAD`; outros métodos retornam `405`. É usado pelo `backend-cd.yml` para validar o deploy.

```json
{ "ok": true, "service": "sefaz-relay", "protocolVersion": "v1", "region": "gru1", "supportedUfs": ["22", "23"] }
```

`region` vem de `VERCEL_REGION` (fallback `local`). O CD exige `ok == true`, `protocolVersion == "v1"` e as UFs `22` e `23` em `supportedUfs`.

### `POST /api/v1/sefaz-relay`

| Header | Obrigatório | Descrição |
| --- | --- | --- |
| `Content-Type: application/json` | Sim | Corpo JSON de até `4096` bytes (`RELAY_MAX_REQUEST_BYTES`) |
| `X-Relay-Secret` | Sim | Valor de `FISCAL_NOTES_BR_RELAY_SECRET`; comparado em tempo constante (SHA-256 + `timingSafeEqual`) |
| `X-Request-Id` | Não | Aceito se casar `^[A-Za-z0-9._-]{1,128}$`; do contrário o relay gera um UUID. Ecoado no header de resposta e nos logs |

O corpo é uma união discriminada por `uf` + `operation`; chaves de topo e de `payload` fora do schema são rejeitadas (`400`). **Nunca** há `url`, `host` ou `path` fornecidos pelo cliente.

| `uf` | `operation` | `payload` | Destino fixo no relay |
| --- | --- | --- | --- |
| `23` (CE) | `qrcode_v2` | `chave_acesso` (44 dígitos), `versao_qrcode: "2"`, `tipo_ambiente: "1"`, `identificador_csc`, `codigo_hash`; opcionais **em conjunto**: `dia_emissao`, `valor_total`, `dig_val` | `POST http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev2/` |
| `23` (CE) | `qrcode_v3` | `chave_acesso` (44 dígitos), `versao_qrcode: "3"`, `tipo_ambiente: "1"` | `POST http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev3/` |
| `22` (PI) | `key_lookup` | `accessKey` (44 dígitos) | `GET https://www.sefaz.pi.gov.br/nfce/api/consultaInfoChave?chave=<accessKey>&data=&total=` |

Todo envelope contém `protocolVersion: "v1"`.

| Situação | HTTP do relay | Envelope | Classificação na API |
| --- | --- | --- | --- |
| SEFAZ respondeu (qualquer status HTTP, corpo ≤ 1 MiB) | `200` | `ok: true`, `upstreamStatus`, `upstreamContentType`, `body` (texto bruto), `durationMs`, `region` | O cliente da UF trata `upstreamStatus` como se fosse a resposta direta (ex.: PI `404` → `FISCAL_NOTE_SEFAZ_NOT_FOUND`) |
| Timeout na SEFAZ | `200` | `ok: false`, `failureOrigin: "sefaz"`, `errorCode: "UPSTREAM_TIMEOUT"` | `SefazTimeoutError` (`failureOrigin: sefaz`) → `504 SEFAZ_TIMEOUT` |
| Corpo da SEFAZ > 1 MiB | `200` | `ok: false`, `failureOrigin: "sefaz"`, `errorCode: "UPSTREAM_RESPONSE_TOO_LARGE"` | `FiscalNoteResponseTooLargeError` → `502` |
| Erro de rede/TLS na SEFAZ | `200` | `ok: false`, `failureOrigin: "sefaz"`, `errorCode: "UPSTREAM_NETWORK_ERROR"` | `SefazTemporarilyUnavailableError` (`sefaz`) → `503` |
| Segredo ausente/incorreto | `401` | `failureOrigin: "relay"`, `errorCode: "RELAY_UNAUTHORIZED"` | `SefazRelayMisconfiguredError` → `503`, alerta `CRITICAL`, **sem** `recordFailure` |
| Payload inválido/UF ou operação fora da allowlist | `400` | `failureOrigin: "relay"`, `errorCode: "RELAY_INVALID_REQUEST"` | `SefazRelayMisconfiguredError` (idem) |
| Método ≠ `POST` | `405` | `RELAY_METHOD_NOT_ALLOWED` | `SefazTemporarilyUnavailableError` (`relay`) |
| Corpo > 4 KiB | `413` | `RELAY_PAYLOAD_TOO_LARGE` | `SefazTemporarilyUnavailableError` (`relay`) |
| `FISCAL_NOTES_BR_RELAY_SECRET` ausente ou < 32 caracteres no relay | `500` | `RELAY_NOT_CONFIGURED` (fail-closed) | `SefazTemporarilyUnavailableError` (`relay`) |
| Falha de plataforma (`5xx`), timeout ou rede entre API e relay, envelope inválido | — | — | `SefazTemporarilyUnavailableError`/`SefazTimeoutError` com `failureOrigin: relay` |

Na API, qualquer status do relay diferente de `200` que não seja `400`/`401` vira `SefazTemporarilyUnavailableError` (`failureOrigin: relay`) e **conta** como falha de infraestrutura no Circuit Breaker da UF; apenas `400`/`401` são tratados como misconfiguração.

## 2. Limites e Timeouts

| Item | Valor | Onde |
| --- | --- | --- |
| Corpo da requisição ao relay | `4096` bytes | relay |
| Corpo lido da SEFAZ | `1_048_576` bytes (1 MiB), cortado em streaming | relay |
| Envelope aceito pela API | `FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES` + `16384` bytes; o `body` interno ainda é limitado a `FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES` | API |
| Timeout do relay para a SEFAZ | `RELAY_UPSTREAM_TIMEOUT_MS`, default `6000`, clamp `1000..8000` | relay |
| Timeout da API para o relay (por tentativa) | `FISCAL_NOTES_HTTP_TIMEOUT_MS` + `FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS` (`7000 + 2000 = 9000 ms`) | API |
| Retry | no máximo 1, após `FISCAL_NOTES_HTTP_RETRY_BACKOFF_MS` (`400 ms`), para timeout/rede/`502`/`503`/`504` | API |
| `probeLockTtlSeconds` do Circuit Breaker | `ceil((9000 × 2 + 400) / 1000) + 5 = 24 s` com relay; `20 s` sem relay | API |
| Redirecionamentos | proibidos (`redirect: 'error'`) em ambos os saltos | API e relay |

O relay precisa abortar a SEFAZ **antes** de a API abortar o relay (`6000 < 7000 + 2000`); assim uma lentidão da SEFAZ chega como `UPSTREAM_TIMEOUT` (`failureOrigin: sefaz`), e não como falha do relay. Se aumentar `RELAY_UPSTREAM_TIMEOUT_MS` ou reduzir `FISCAL_NOTES_HTTP_TIMEOUT_MS`, preserve essa desigualdade.

## 3. Variáveis de Ambiente

### Danfy API (somente processo `api`; detalhes em [Configuração](../../configuration.md))

| Variável | Regra | Default | Descrição |
| --- | --- | --- | --- |
| `FISCAL_NOTES_BR_RELAY_URL` | Condicional | — | URL base `http(s)` do relay (sem path; a API acrescenta `/api/v1/sefaz-relay`). Exige o segredo |
| `FISCAL_NOTES_BR_RELAY_SECRET` | Condicional | — | Segredo compartilhado (mínimo 32 caracteres). Exige a URL |
| `FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS` | Default | `2000` | Folga somada ao timeout HTTP ao chamar o relay (`500..5000`) |
| `FISCAL_NOTES_SEFAZ_PI_BASE_URL` | Default | `https://www.sefaz.pi.gov.br` | Base URL da SEFAZ-PI no modo direto (sem relay) |

URL e segredo são validados em conjunto no boot: informar só um dos dois falha a inicialização.

### `sefaz-relay` (variáveis do projeto Vercel)

| Variável | Obrigatória | Default | Descrição |
| --- | --- | --- | --- |
| `FISCAL_NOTES_BR_RELAY_SECRET` | Sim | — | Mesmo valor configurado na API. Ausente/curto → `500 RELAY_NOT_CONFIGURED` |
| `RELAY_UPSTREAM_TIMEOUT_MS` | Não | `6000` | Timeout para a SEFAZ (`1000..8000`) |
| `VERCEL_REGION` | Não | `local` | Injetada pela Vercel (`gru1`) |

### GitHub Environment `sefaz-relay-production` (job `deploy-sefaz-relay`)

| Nome | Tipo | Uso |
| --- | --- | --- |
| `VERCEL_TOKEN` | Secret | Token da Vercel para `vercel pull/build/deploy` |
| `VERCEL_ORG_ID` | Secret | ID da organização/time na Vercel |
| `VERCEL_PROJECT_ID` | Secret | ID do projeto do relay |
| `SEFAZ_RELAY_PRODUCTION_URL` | Variable | URL pública `https://…` do relay; usada na validação de `/api/v1/health` e como URL do Environment |

O job falha antes de qualquer deploy se algum deles estiver ausente ou se a URL não começar com `https://`.

## 4. Segredos

- **Fonte da verdade:** Bitwarden — itens de `danfy-finance-dev` (desenvolvimento) e `Danfy Production` (produção). O mesmo valor de `FISCAL_NOTES_BR_RELAY_SECRET` precisa existir na Vercel (variável de **Production**, marcada como sensível) e no env file de produção da API gerenciado pelo executor de deploy (repositório `danfy-infra`; ver [Deploy](../../deploy.md)).
- Gere com ≥ 32 caracteres aleatórios (por exemplo `openssl rand -base64 48`). Nunca comite valores reais; `.env.exemple` mantém a linha comentada e com placeholder.
- `VERCEL_*` ficam apenas no GitHub Environment `sefaz-relay-production`; nunca em logs, argumentos de comando ou artefatos.
- **Rotação:** (1) gere o novo valor e salve no Bitwarden; (2) atualize a variável na Vercel e faça redeploy do relay (painel Vercel → *Redeploy*, ou nova release); (3) atualize o env file da VPS e reinicie a API pelo executor. Entre (2) e (3) as consultas recebem `401` do relay: a API responde `503`, emite o alerta `CRITICAL` `FISCAL_NOTE_RELAY_MISCONFIGURED` e **não** abre o Circuit Breaker. Faça (2) e (3) em sequência curta.

## 5. Observabilidade

- **`X-Request-Id`:** a API propaga o `requestId` do contexto de observabilidade; o relay o devolve no header e o inclui em todos os logs, permitindo correlacionar API ↔ Vercel.
- **Logs do relay (JSON, Zero-PII):** `RELAY_REQUEST_COMPLETED`, `RELAY_UPSTREAM_FAILED`, `RELAY_REQUEST_REJECTED`, com apenas `event`, `requestId`, `uf`, `operation`, `upstreamStatus`, `errorCode`, `durationMs` e `region`. Nunca registram chave de acesso, segredo, corpo ou headers sensíveis.
- **Logs da API:** `FISCAL_NOTE_SEFAZ_REQUEST_FAILED` e `FISCAL_NOTE_SEFAZ_PARSER_FAILURE` ganham `failureOrigin` (`relay` | `sefaz`) e `transport` (`relay` | `direct`). `FISCAL_NOTE_RELAY_MISCONFIGURED` (`error`) inclui `relayStatus`.
- **Alerta:** `CRITICAL` com chave `fiscal-notes:relay:misconfigured` para `401`/`400` do relay.
- **Métricas:** `fiscal_notes.sefaz.query.total` ganha `outcome: 'relay_error'` (falha atribuída ao relay); `fiscal_notes.unsupported_uf.total{uf}` mede demanda por UF ainda não suportada (ver [matriz de UFs](./uf-support-matrix.md)).
- O estado do relay nunca entra em `/health/liveness` ou `/health/readiness` da API.

## 6. Setup Inicial na Vercel (uma vez)

1. Crie o projeto do relay na Vercel (sugestão de nome: `danfy-sefaz-relay`). Mantenha **Root Directory vazio** (`.`): o deploy via CLI roda com `working-directory: sefaz-relay`, e o `vercel.json` já fixa `regions: ["gru1"]`, `framework: null`, `buildCommand: ""` e `outputDirectory: "."`.
2. Defina o runtime Node.js do projeto em `24.x` (compatível com `engines` de `sefaz-relay/package.json`).
3. **Desative o auto-deploy por push.** Prefira não conectar o repositório Git ao projeto; se já estiver conectado, desconecte-o em *Settings → Git* ou configure um *Ignored Build Step* que sempre cancele o build (`exit 0`). Os nomes de menu podem variar; o critério de aceite é que **nenhum push gere deployment de produção** — todo deploy sai do `backend-cd.yml`.
4. Cadastre `FISCAL_NOTES_BR_RELAY_SECRET` (e, se necessário, `RELAY_UPSTREAM_TIMEOUT_MS`) como variáveis do ambiente **Production** do projeto.
5. Obtenha `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID` (por exemplo via `vercel link` local ou em *Project Settings*), e crie um token dedicado e de escopo mínimo (`VERCEL_TOKEN`).
6. No GitHub, em *Settings → Environments → sefaz-relay-production*, cadastre os secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` e a variable `SEFAZ_RELAY_PRODUCTION_URL` (URL pública do relay, sem barra final obrigatória).
7. No env file de produção da API (via executor de deploy), defina `FISCAL_NOTES_BR_RELAY_URL` (mesma URL pública) e `FISCAL_NOTES_BR_RELAY_SECRET`.
8. Faça a primeira release e confirme o health e o smoke test da seção 9.

> [!IMPORTANT]
> Habilite a configuração da VPS (passo 7) somente depois de o relay estar publicado e saudável. Com URL e segredo ativos, **todas** as consultas de produção passam pelo relay.

## 7. Deploy Controlado

O gatilho é `release: published` não-prerelease (`vX.Y.Z`) em `.github/workflows/backend-cd.yml`:

```text
Release vX.Y.Z
  └── build-and-scan -> publish-manifest
                          ├──> deploy-sefaz-relay (Environment sefaz-relay-production)
                          │      valida tag e secrets/vars
                          │      npm ci, typecheck, npm test em sefaz-relay
                          │      npx --no-install vercel pull/build/deploy
                          │      GET <SEFAZ_RELAY_PRODUCTION_URL>/api/v1/health (retry)
                          └──> deploy-production (VPS, Environment production)
                                 (needs: publish-manifest + deploy-sefaz-relay)
```

- O job `deploy-sefaz-relay` só executa quando `sefaz-relay/` mudou desde o último deploy do relay e depois de todos os builds da release ([critério](../../platform/ci-cd/continuous-delivery.md)). Usa o GitHub Environment dedicado `sefaz-relay-production` (isolado de `production` para não marcar `production` como verde quando o build/scan da imagem ou o deploy da VPS falhar) e `concurrency` própria (`production-sefaz-relay-deploy`, sem cancelar execuções em andamento). Regras de proteção do Environment `sefaz-relay-production` (aprovação, quando configuradas) valem para ele.
- A Vercel CLI é fixada em `devDependencies` de `sefaz-relay/package.json` (`vercel@68.0.0`) com integridade verificada em `sefaz-relay/package-lock.json`, instalada via `npm ci` (em step sem segredos de deploy e com cache desabilitado via `package-manager-cache: false`) e executada por `npx --no-install vercel` — sem `npm install --global`. Atualizações são acompanhadas via Dependabot (`/sefaz-relay`).
- **Ordem segura:** se o deploy ou o health do relay falhar, `deploy-production` **não executa** e a VPS permanece na versão anterior. Como o contrato `v1` é aditivo, relay novo + API antiga e relay novo + API nova são compatíveis (inclusive durante rollback da API).
- O CI (`sefaz-relay-quality` em `backend-ci.yml`) valida formatação, lint, tipos, build e testes unitários em PRs/pushes que toquem `sefaz-relay/**`.

## 8. Adicionar uma Nova UF

1. Execute o [protocolo de diagnóstico](./uf-support-matrix.md#protocolo-de-diagnóstico) e classifique o Tier. Tier D não entra.
2. **`sefaz-relay/`** (mudança estritamente aditiva — não altere operações existentes): adicione a UF a `RELAY_SUPPORTED_UFS` e à união `RelayRequestV1` (`relay.contract.ts`), a resolução fechada de destino (`relay.allowlist.ts`, com checagem de chaves permitidas) e testes de allowlist/handler.
3. **API (`fiscal-notes`):** registre a UF em `FiscalNoteSupportedUfs`, hosts de QR Code em `FISCAL_NOTE_ALLOWED_HOSTS_BY_UF`, crie `Sefaz<UF>HttpClient` (modo relay + direto, `redirect: 'error'`, limite de 1 MB), parser Zero-PII e `Sefaz<UF>Provider`, e registre-os em `FiscalNotesModule` (`FISCAL_NOTE_PROVIDERS_TOKEN`). Estenda `SefazRelayRequest` com a nova operação.
4. Cubra com testes (VO, cliente, parser com fixture sanitizada, provider, E2E/integração) e atualize esta página, a [matriz](./uf-support-matrix.md), o [contrato HTTP](./http-and-error-contracts.md) e a spec da mudança.
5. Entregue na mesma release: relay (aditivo) sobe antes da API. Confirme `supportedUfs` no health.

## 9. Validação Manual e Troubleshooting

Valide com valores reais **fora** do repositório (exemplo com placeholders):

```bash
curl -sS "$SEFAZ_RELAY_PRODUCTION_URL/api/v1/health"
# 401 sem segredo
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$SEFAZ_RELAY_PRODUCTION_URL/api/v1/sefaz-relay" \
  -H 'Content-Type: application/json' -d '{}'
# 400 com segredo e UF fora da allowlist
curl -sS -X POST "$SEFAZ_RELAY_PRODUCTION_URL/api/v1/sefaz-relay" \
  -H 'Content-Type: application/json' -H "X-Relay-Secret: $RELAY_SECRET" \
  -d '{"protocolVersion":"v1","uf":"99","operation":"key_lookup","payload":{"accessKey":"0"}}'
```

| Sintoma | Causa provável | Ação |
| --- | --- | --- |
| Alerta `FISCAL_NOTE_RELAY_MISCONFIGURED` com `relayStatus: 401` | Segredo da API ≠ segredo da Vercel | Alinhe os valores (seção 4) e redeploy do relay |
| `relayStatus: 400` | Contrato divergente entre API e relay (API mais nova que o relay) | Confirme a ordem relay → API; faça deploy do relay compatível |
| `outcome: 'relay_error'` com `failureOrigin: relay` e CB abrindo | Indisponibilidade/timeout da Vercel, `500 RELAY_NOT_CONFIGURED` | Verifique deployment/variáveis na Vercel; rollback do relay se necessário |
| `failureOrigin: sefaz` com `UPSTREAM_TIMEOUT` | SEFAZ lenta | Aguarde cooldown do CB; avalie `RELAY_UPSTREAM_TIMEOUT_MS` |
| API não sobe: `FISCAL_NOTES_BR_RELAY_SECRET is required…` | Só URL **ou** só segredo definidos | Defina ambos ou nenhum |

## 10. Rollback

| Componente | Procedimento |
| --- | --- |
| **Relay** | Promova o deployment anterior na Vercel (`vercel rollback` ou painel), sem mexer na VPS. O contrato aditivo garante compatibilidade com a API em produção. |
| **API** | Rollback pelo executor (`danfy-backend-deploy rollback previous`; ver [Continuous Delivery](../../platform/ci-cd/continuous-delivery.md)). O relay novo permanece compatível com a API anterior. |
| **Desligar o relay (emergência)** | Remova `FISCAL_NOTES_BR_RELAY_URL` **e** `FISCAL_NOTES_BR_RELAY_SECRET` do env file da API e reinicie: as UFs voltam ao modo direto. A UF `22` (PI) tende a falhar com `503` por geo-blocking a partir da VPS; a UF `23` (CE) segue funcionando. |
| **Release que falhou no relay** | `deploy-production` não roda; corrija a causa (secrets/variables, testes, Vercel) e publique nova release. |
