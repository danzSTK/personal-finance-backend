---
area: fiscal-notes
type: spec-decisions
status: implemented
issue: 147
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions — SEFAZ-PI (UF 22), SEFAZ BR Relay e Matriz Multi-UF

## DEC-001 — Rotear todas as UFs (CE e PI) pelo SEFAZ BR Relay em produção

Status: accepted

Decision:
Quando `FISCAL_NOTES_BR_RELAY_URL` e `FISCAL_NOTES_BR_RELAY_SECRET` estiverem configuradas na Danfy API, **todas** as UFs suportadas (`23` CE e `22` PI, e futuras UFs) trafegarão pelo `sefaz-relay`. Quando ausentes (desenvolvimento local no Brasil), os providers fazem chamadas diretas às SEFAZs.

Reason:
1. Teste ao vivo a partir da Vercel `gru1` (São Paulo) comprovou que tanto **SEFAZ-PI** (`200 OK`, 432ms) quanto **SEFAZ-CE** (`200 OK`, 264ms — mais rápido que os ~978ms diretos da VPS em Ashburn/US) funcionam perfeitamente saindo de São Paulo.
2. Blindagem preventiva: caso a SEFAZ-CE ative geo-blocking contra IPs estrangeiros no futuro (como a SEFAZ-PI já faz via Azion), a produção não sofre indisponibilidade.
3. Unifica transporte, timeout, observabilidade e política anti-SSRF em um único caminho produtivo.

Impact:
`SefazCeHttpClient` e `SefazPiHttpClient` compartilham `SefazRelayHttpClient` como transporte opcional.

---

## DEC-002 — Micro-serviço `sefaz-relay/` no mesmo repositório (TypeScript / Node 24) com núcleo agnóstico

Status: accepted

Decision:
Hospedar o código do relay na pasta `sefaz-relay/` dentro do próprio repositório `personal-finance-backend`, escrito em TypeScript (Node.js 24, usando `fetch` nativo e zero dependências pesadas), com separação estrita entre núcleo puro (`src/core/`) e adaptador da plataforma (`api/v1/*.ts` para Vercel).

Reason:
1. Mantém contrato, allowlist por UF e providers do `api/` versionados atomicamente na mesma PR.
2. Evita overhead operacional de gerenciar um repositório extra para ~200 linhas de código.
3. Permite cumprir a Issue `#148` (migração para AWS Lambda `sa-east-1`) adicionando apenas um adaptador fino de Lambda sem reescrever regras, testes ou o cliente na API principal.

Impact:
`.github/workflows/backend-ci.yml` ganha o job leve `sefaz-relay-quality` acionado também por mudanças em `sefaz-relay/**`.

---

## DEC-003 — Envelope JSON explícito (`ok` / `failureOrigin`) no `sefaz-relay` para preservar observabilidade

Status: accepted

Decision:
`POST /api/v1/sefaz-relay` retorna HTTP `200 OK` com envelope JSON estruturado sempre que o próprio Relay executou normalmente a tentativa contra a SEFAZ — encapsulando `upstreamStatus` + `body` (quando a SEFAZ respondeu HTTP) ou `ok: false, failureOrigin: 'sefaz', errorCode` (timeout, > 1 MiB ou erro de rede na SEFAZ). Erros HTTP `401`, `400`, `405` e `5xx` no nível HTTP do Relay indicam exclusivamente falhas originadas no próprio Relay (`failureOrigin: 'relay'`).

Reason:
Se o Relay devolvesse diretamente o HTTP status da SEFAZ (ex.: `502` ou `503`), a Danfy API não saberia distinguir uma queda/timeout da Vercel de uma queda da SEFAZ estadual, nem diferenciar um `401` de segredo desalinhado de um erro da SEFAZ.

Impact:
A Danfy API preserva 100% da classificação de erros da SEFAZ (`HTTP_ERROR`, `TIMEOUT`, `RESPONSE_TOO_LARGE`, `NETWORK_ERROR`), adiciona `failureOrigin` nos logs estruturados, e trata `401`/`400` do Relay com alerta `CRITICAL` `FISCAL_NOTE_RELAY_MISCONFIGURED` **sem** abrir o circuit breaker da SEFAZ.

---

## DEC-004 — Deploy controlado do `sefaz-relay` acoplado à `release: published` no `backend-cd.yml` (Expand-First)

Status: accepted

Decision:
Desativar auto-deploy automático por push na integração Git da Vercel e executar o deploy produtivo do `sefaz-relay` via Vercel CLI dentro de `.github/workflows/backend-cd.yml`, no mesmo gatilho `on: release: types: [published]` (não-prerelease), rodando como pré-requisito (`needs`) do job `deploy-production` da VPS. O contrato `/api/v1/sefaz-relay` seguirá evolução estritamente aditiva.

Reason:
1. Alinha o `sefaz-relay` ao mesmo modelo rigoroso de releases imutáveis (`vX.Y.Z`) já adotado pela Danfy API.
2. Garante a ordem segura **Relay primeiro → API depois**: novas UFs já estarão ativas no Relay antes de o novo container da API entrar em produção, e se o deploy ou `/api/v1/health` do Relay falhar, a VPS não é tocada.
3. Em caso de rollback da API na VPS, o Relay novo permanece 100% retrocompatível com a versão anterior da API.

Impact:
Requer configurar uma única vez no GitHub Environment `production` as credenciais `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` e a variável `SEFAZ_RELAY_PRODUCTION_URL`, além de `FISCAL_NOTES_BR_RELAY_SECRET` no Bitwarden (`Danfy Production`), na Vercel e na VPS.

---

## DEC-005 — Parser da SEFAZ-PI descarta `abaDestinatarioRemetenteHtml`, `abaInformacoesAdicionaisHtml` e `abaCupomHtml`

Status: accepted

Decision:
`SefazPiParser` (`sefaz-pi-json-v1`) lerá exclusivamente os campos raiz necessários (`chaveNfe`, `numero`, `versao`, `cancelado`, `eventos`) e as 5 abas estruturadas `abaNfeHtml`, `abaEmitenteHtml`, `abaProdutosServicosHtml`, `abaTotaisHtml` e `abaCobrancaHtml`, mantendo `xsltVersion: null` e ignorando integralmente `abaDestinatarioRemetenteHtml`, `abaInformacoesAdicionaisHtml` e `abaCupomHtml`.

Reason:
Inspeção da nota real da SEFAZ-PI revelou que `abaCupomHtml` e `abaInformacoesAdicionaisHtml` contêm texto livre com dados pessoais de terceiros (ex.: nome completo do atendente/vendedor) e o bloco `CONSUMIDOR`, enquanto todas as informações necessárias para `ParsedFiscalNoteData` já existem estruturadas e com alta precisão (ex.: `Valor unitário de comercialização` com 10 casas decimais e `Data de Emissão` com offset `-03:00`) nas 5 abas selecionadas.

Impact:
Reforça a política Zero-PII/LGPD por construção (nem sequer parseia blocos com dados pessoais) e simplifica a manutenção do parser.

---

## DEC-006 — SEFAZ-PI `HTTP 404` tratado como erro de negócio (`FiscalNoteSefazNotFoundError`)

Status: accepted

Decision:
No `SefazPiHttpClient`, uma resposta `HTTP 404` da SEFAZ-PI (observada ao vivo como `{"error":"NFC-e não encontrada"}` para chaves mod-11 válidas inexistentes) será mapeada diretamente para `FiscalNoteSefazNotFoundError` sem retry e contará como sucesso de infraestrutura no Circuit Breaker (mesma semântica de `BUSINESS_ERROR` da SEFAZ-CE).

Reason:
Diferentemente da SEFAZ-CE (que retorna `HTTP 200` com `{ erro: "..." }`), a SEFAZ-PI usa `HTTP 404` para sinalizar nota inexistente. Tratar `404` como erro de infraestrutura abriria indevidamente o Circuit Breaker da UF `22` quando usuários digitassem chaves incorretas.

Impact:
Comportamento uniforme entre CE e PI no contrato HTTP da API (`404 FISCAL_NOTE_SEFAZ_NOT_FOUND`) e na saúde do Circuit Breaker.
