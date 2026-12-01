---
area: fiscal-notes
type: spec-requirements
status: implemented
issue: 147
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../fiscal-notes/README.md
  - ../../../fiscal-notes/concepts/input-and-provider-strategy.md
  - ../../../platform/ci-cd/continuous-delivery.md
---

# Requirements — SEFAZ-PI (UF 22), SEFAZ BR Relay e Matriz Multi-UF

## 1. Objetivo

Expandir o módulo `fiscal-notes` para suportar leitura, pré-visualização, importação e vínculo de **NFC-e (modelo `65`) emitidas no Piauí (UF `22`, SEFAZ-PI)** em produção sem mover a VPS atual (`Oracle Cloud Ashburn / EUA`), introduzindo um micro-serviço HTTP enxuto e autenticado (`sefaz-relay/`) hospedado em São Paulo (inicialmente na **Vercel `gru1`**), além de:

- Blindar o transporte de **todas** as UFs suportadas (CE `23` e PI `22`) em produção via Relay BR, mantendo acesso direto em desenvolvimento local quando o relay não estiver configurado;
- Preservar integralmente (e enriquecer) a fundação de observabilidade, métricas, logs Zero-PII, circuit breaker por UF e alertas operacionais já existente;
- Controlar o deploy do `sefaz-relay` sob o mesmo gatilho imutável de release do backend (`release: published` em `.github/workflows/backend-cd.yml`), sem auto-deploy descontrolado na `main` e sem risco de incompatibilidade durante deploy ou rollback;
- Inaugurar a **matriz viva de compatibilidade dos 27 estados** e uma métrica leve (Zero-PII) de demanda por UF ainda não suportada.

## 2. Contexto e Evidências Empíricas

Testes ao vivo realizados antes da especificação comprovaram:

1. **SEFAZ-PI (UF `22`) direto do Brasil (PC local) e de São Paulo (`Vercel gru1` / `AWS sa-east-1`, `AS16509`):**
   - `GET https://www.sefaz.pi.gov.br/nfce/api/consultaInfoChave?chave=<44-digitos>&data=&total=` retorna `HTTP 200` (`application/json`, ~60 KB, ~432ms via `gru1`) sem exigir resolução de CAPTCHA no servidor, contendo emitente, itens, totais, pagamentos, protocolo e flag `cancelado`.
   - Para chave de 44 dígitos válida em mod-11 porém inexistente, retorna `HTTP 404` (`application/json`) com `{"error":"NFC-e não encontrada"}`.
2. **SEFAZ-PI a partir da VPS de produção (`danfy-oracle-machine`, Ashburn/US):**
   - O WAF da Azion (`az_asm` / `az_botm`) encerra imediatamente a conexão TCP/HTTP2 (~33ms) por geo-blocking de IP estrangeiro.
3. **SEFAZ-CE (UF `23`) via `Vercel gru1`:**
   - `POST http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev3/` retorna `HTTP 200` (`4523 bytes`, ~264ms via `gru1`, inclusive mais rápido que os ~978ms observados diretamente da VPS nos EUA).

### Documentos de Referência

- [docs/fiscal-notes/README.md](../../../fiscal-notes/README.md)
- [docs/fiscal-notes/concepts/input-and-provider-strategy.md](../../../fiscal-notes/concepts/input-and-provider-strategy.md)
- [docs/fiscal-notes/flows/preview-and-resilience.md](../../../fiscal-notes/flows/preview-and-resilience.md)
- [docs/fiscal-notes/reference/http-and-error-contracts.md](../../../fiscal-notes/reference/http-and-error-contracts.md)
- [docs/platform/ci-cd/continuous-delivery.md](../../../platform/ci-cd/continuous-delivery.md)
- [docs/deploy.md](../../../deploy.md)
- [docs/configuration.md](../../../configuration.md)

## 3. Escopo (In Scope)

1. **Micro-serviço `sefaz-relay/` (no mesmo repositório `personal-finance-backend`):**
   - Aplicação TypeScript (Node.js 24) mínima, sem banco de dados e sem dependência pesada, com núcleo puro desacoplado do adaptador serverless (`Vercel gru1` agora; pronto para adaptador AWS Lambda `sa-east-1` na Issue `#148`).
   - Endpoint versionado `POST /api/v1/sefaz-relay` + health check leve `GET /api/v1/health`.
   - Autenticação obrigatória via header `X-Relay-Secret` (comparação timing-safe).
   - Allowlist fechada por UF/operação (nunca aceita URL livre do cliente):
     - `UF 23` (`CE`): `qrcode_v2` e `qrcode_v3` → `http://nfce.sefaz.ce.gov.br/nfce/api/notasFiscal/qrcodev2/` e `/qrcodev3/`.
     - `UF 22` (`PI`): `key_lookup` → `https://www.sefaz.pi.gov.br/nfce/api/consultaInfoChave`.
   - Timeout interno menor que o timeout do caller (`api/`), limite rígido de leitura de resposta de 1 MiB (`1_048_576` bytes), `redirect: 'error'` e logs estruturados Zero-PII correlacionados por `X-Request-Id`.
2. **Transporte Relay BR opcional na Danfy API (`api/`):**
   - Variáveis de ambiente opcionais `FISCAL_NOTES_BR_RELAY_URL`, `FISCAL_NOTES_BR_RELAY_SECRET` e `FISCAL_NOTES_SEFAZ_PI_BASE_URL` (com validação Joi de consistência: URL e segredo devem ser configurados juntos quando o relay estiver habilitado).
   - Quando o Relay BR estiver configurado (produção na VPS), **todas** as UFs suportadas (`CE` e `PI`) roteiam suas consultas externas pelo Relay BR.
   - Quando o Relay BR **não** estiver configurado (desenvolvimento local no Brasil / testes sem relay), os providers executam chamadas diretas às respectivas SEFAZs.
   - Preservação integral da observabilidade, separando explicitamente falhas originadas no **Relay** (`failureOrigin: 'relay'`) de falhas originadas na **SEFAZ** (`failureOrigin: 'sefaz'`), com propagação de `X-Request-Id`.
3. **Provider SEFAZ-PI (UF `22`) no módulo `fiscal-notes`:**
   - Suporte à UF `'22'` em `FiscalNoteSupportedUfs`, allowlist de hosts de QR Code do PI (`www.sefaz.pi.gov.br`, `sefaz.pi.gov.br`, `webas.sefaz.pi.gov.br`), cliente HTTP (`SefazPiHttpClient`), parser dedicado (`SefazPiParser`) e `SefazPiProvider` registrado no `FiscalNoteProviderRegistry`.
   - Suporte a QR Code v2 (normal e contingência), QR Code v3 e chave de acesso de 44 dígitos para o Piauí.
   - Extração segura apenas das abas estruturadas (`abaNfeHtml`, `abaEmitenteHtml`, `abaProdutosServicosHtml`, `abaTotaisHtml`, `abaCobrancaHtml`), descartando completamente `abaDestinatarioRemetenteHtml`, `abaInformacoesAdicionaisHtml` e `abaCupomHtml` para reforço Zero-PII.
4. **Métrica de demanda por UF não suportada:**
   - Incrementar contador leve (Zero-PII) em `FiscalNoteQueryService` quando uma chave NFC-e válida pertencer a uma UF ainda não suportada (`FISCAL_NOTE_UNSUPPORTED_UF`), com label apenas de `uf` (2 dígitos IBGE).
5. **CI/CD controlado e documentação completa:**
   - Adicionar validações de `sefaz-relay/` na CI (`.github/workflows/backend-ci.yml`).
   - Adicionar job de deploy do `sefaz-relay` em `.github/workflows/backend-cd.yml` disparado exclusivamente por `release: published` (`vX.Y.Z`), rodando **antes** do `deploy-production` da API na VPS, com verificação de health/smoke pós-deploy.
   - Documentação viva completa cobrindo:
     - Arquitetura, segurança, contrato HTTP, observabilidade e operação do `sefaz-relay`;
     - Fluxo completo de deploy controlado (Vercel `gru1`, desativação de auto-deploy por push, secrets no Bitwarden + GitHub Actions, ordem de deploy, compatibilidade expand/contract e rollback);
     - Matriz viva das 27 UFs (`docs/fiscal-notes/reference/uf-support-matrix.md`);
     - Atualização de `docs/fiscal-notes/**`, `docs/integrations/fiscal-notes/README.md`, `docs/configuration.md`, `docs/deploy.md`, `docs/platform/ci-cd/**`, `docs/platform/observability/**` e `docs/tests/**`.

## 4. Fora de Escopo (Out of Scope)

- Suporte a NF-e (modelo `55`), CF-e/MFE (modelo `59`) ou NFS-e.
- Suporte a outras UFs além de CE (`23`) e PI (`22`) nesta PR.
- Alteração de schema PostgreSQL / migrations (nenhuma mudança de tabela é necessária).
- Provisionamento e migração do Relay para AWS Lambda `sa-east-1` (escopo exclusivo da Issue `#148`, embora o núcleo de `sefaz-relay/` já nasça desacoplado para isso).
- Alteração nos endpoints públicos HTTP ou contratos de resposta existentes de `fiscal-notes` (apenas ampliação da UF suportada e documentação).

## 5. Regras de Negócio e Requisitos Funcionais

### RF-01 — Validação de entrada e suporte à UF `22` (PI)
- `WHEN` um usuário enviar uma URL de QR Code, payload `p` (v2 normal, v2 contingência ou v3) ou chave de 44 dígitos de uma NFC-e modelo `65` em produção da UF `22` (PI),
- `THE SYSTEM SHALL` validar a chave (44 dígitos, modelo `65`, DV módulo 11, ambiente produção) e rotear a consulta ao `SefazPiProvider`.
- `IF` a URL do QR Code do PI possuir host fora da allowlist da UF `22` (`www.sefaz.pi.gov.br`, `sefaz.pi.gov.br`, `webas.sefaz.pi.gov.br`),
- `THEN` o sistema deverá emitir o log `FISCAL_NOTE_UNKNOWN_QR_HOST` e o alerta operacional `WARN`, sem jamais requisitar a URL informada pelo cliente.

### RF-02 — Consulta e parsing da SEFAZ-PI (`SefazPiProvider`)
- `WHEN` houver cache miss para uma nota da UF `22`,
- `THE SYSTEM SHALL` consultar a SEFAZ-PI (via Relay BR se configurado, ou diretamente em dev local) usando a chave de 44 dígitos (`GET /nfce/api/consultaInfoChave?chave=<44-digitos>&data=&total=`).
- `IF` a SEFAZ-PI responder `HTTP 404` (ex.: `{"error":"NFC-e não encontrada"}`),
- `THEN` o sistema deverá classificar como erro de negócio `404 FISCAL_NOTE_SEFAZ_NOT_FOUND` e registrar sucesso de infraestrutura no circuit breaker da UF `22` (sem contar como queda da SEFAZ).
- `IF` a SEFAZ-PI retornar `cancelado === true` (ou evento de cancelamento/denegação),
- `THEN` o sistema deverá rejeitar com `422 FISCAL_NOTE_CANCELLED_OR_DENIED` e registrar sucesso de infraestrutura no circuit breaker da UF `22`.
- `WHEN` a SEFAZ-PI retornar `HTTP 200` com `cancelado === false`,
- `THE SYSTEM SHALL` extrair emitente (`issuerName`, `issuerCnpj`, `issuerAddress`), metadados (`number`, `series`, `issuedAt`, `issuedDate`, `protocol`, `xmlVersion`), totais (`grossAmountCents`, `discountAmountCents`, `payableAmountCents`, `taxAmountCents`, `changeAmountCents`), `items[]` e `payments[]` com `parserVersion = 'sefaz-pi-json-v1'`, aplicando as mesmas regras de integridade financeira e truncamento/validação de domínio existentes.
- `THE SYSTEM SHALL` ignorar completamente `abaDestinatarioRemetenteHtml`, `abaInformacoesAdicionaisHtml` e `abaCupomHtml`, garantindo política estrita Zero-PII.

### RF-03 — Roteamento pelo SEFAZ BR Relay
- `WHEN` `FISCAL_NOTES_BR_RELAY_URL` e `FISCAL_NOTES_BR_RELAY_SECRET` estiverem configuradas na API,
- `THE SYSTEM SHALL` rotear tanto `SefazCeHttpClient` (UF `23`) quanto `SefazPiHttpClient` (UF `22`) através de `POST <FISCAL_NOTES_BR_RELAY_URL>/api/v1/sefaz-relay` com header `X-Relay-Secret` e propagação de `X-Request-Id`.
- `WHEN` `FISCAL_NOTES_BR_RELAY_URL` não estiver configurada,
- `THE SYSTEM SHALL` executar a chamada HTTP diretamente para a respectiva base URL da SEFAZ (`FISCAL_NOTES_SEFAZ_CE_BASE_URL` ou `FISCAL_NOTES_SEFAZ_PI_BASE_URL`).
- `IF` apenas uma entre `FISCAL_NOTES_BR_RELAY_URL` e `FISCAL_NOTES_BR_RELAY_SECRET` estiver preenchida na configuração,
- `THEN` a validação de ambiente (`Joi`) deverá falhar no boot (fail-fast), evitando subida em estado inconsistente.

### RF-04 — Segurança e contrato do micro-serviço `sefaz-relay/`
- `WHEN` uma requisição chegar a `POST /api/v1/sefaz-relay` sem `X-Relay-Secret` válido (comparado em tempo constante) ou com método HTTP diferente de `POST`,
- `THE SYSTEM SHALL` responder `401 Unauthorized` (ou `405 Method Not Allowed`) sem realizar nenhuma chamada externa.
- `WHEN` o payload solicitar UF, canal ou parâmetros fora do schema estrito permitido (ex.: chave != 44 dígitos, UF não registrada na allowlist do relay, campos inválidos),
- `THE SYSTEM SHALL` responder `400 Bad Request` sem realizar nenhuma chamada externa.
- `THE SYSTEM SHALL` montar a URL de destino exclusivamente a partir de constantes fixas internas por UF (nunca aceitar `url`, `host` ou `path` fornecidos na requisição), com `redirect: 'error'` e limite rígido de resposta de 1 MiB (`1_048_576` bytes).
- `WHEN` `GET /api/v1/health` for chamado,
- `THE SYSTEM SHALL` responder `200 OK` com status leve (`{ ok: true, service: 'sefaz-relay', protocolVersion: 'v1', region, supportedUfs: ['22', '23'] }`), sem expor segredos nem acionar SEFAZs externas.

### RF-05 — Observabilidade e distinção Relay vs SEFAZ
- `WHEN` uma consulta passar pelo Relay BR e falhar,
- `THE SYSTEM SHALL` distinguir explicitamente no log estruturado (e no alerta operacional quando aplicável) se a falha ocorreu no **Relay** (`failureOrigin: 'relay'`, ex.: `401` segredo inválido, `400` contrato inválido, indisponibilidade da Vercel) ou na **SEFAZ upstream** (`failureOrigin: 'sefaz'`, ex.: `upstreamStatus: 503`, `UPSTREAM_TIMEOUT`, `UPSTREAM_RESPONSE_TOO_LARGE`, `UPSTREAM_NETWORK_ERROR`).
- `IF` o Relay retornar `401` (segredo desalinhado) ou `400` (incompatibilidade de contrato),
- `THEN` a Danfy API deverá emitir log `error` + alerta operacional `CRITICAL` específico de misconfiguração do Relay (`FISCAL_NOTE_RELAY_MISCONFIGURED`), **sem** mascarar a falha como "SEFAZ caiu" e **sem** fazer retry inútil.
- `WHEN` a SEFAZ retornar timeout, payload > 1 MiB ou HTTP não-2xx através do Relay,
- `THE SYSTEM SHALL` classificar nos mesmos erros de aplicação e métricas já existentes (`SEFAZ_TIMEOUT` / `TIMEOUT`, `FISCAL_NOTE_RESPONSE_TOO_LARGE` / `RESPONSE_TOO_LARGE`, `SefazTemporarilyUnavailableError` com `httpStatus` / `HTTP_ERROR`), acionando normalmente o circuit breaker da UF.

### RF-06 — Métrica de demanda por UF não suportada
- `WHEN` uma entrada de NFC-e passar nas validações estruturais (44 dígitos, modelo `65`, mod-11 válido), mas sua UF não estiver em `FiscalNoteSupportedUfs`,
- `THE SYSTEM SHALL` continuar retornando `422 FISCAL_NOTE_UNSUPPORTED_UF` e incrementar o contador `fiscal_notes.unsupported_uf.total` com label `{ uf }` (somente código IBGE de 2 dígitos, Zero-PII).

### RF-07 — Deploy controlado e compatibilidade entre `sefaz-relay` e `api`
- `WHEN` uma Release semântica não-prerelease (`vX.Y.Z`) for publicada no GitHub,
- `THE SYSTEM SHALL` executar no `.github/workflows/backend-cd.yml` o deploy do `sefaz-relay` na Vercel (`gru1`) **antes** do job `deploy-production` da API na VPS, validando `/api/v1/health` do relay após o deploy.
- `THE SYSTEM SHALL` manter o contrato `v1` do `sefaz-relay` estritamente retrocompatível (mudanças aditivas apenas), garantindo que o relay novo atenda tanto a API antiga (durante o deploy ou em caso de rollback da API) quanto a API nova.
- `THE SYSTEM SHALL` documentar claramente a desativação do auto-deploy automático por push na Vercel para que a produção do relay siga exclusivamente o ciclo de Release do repositório.

## 6. Casos de Borda (Edge Cases)

1. **SEFAZ-PI com itens de quantidade fracionada (peso em KG) ou desconto por item/global:**
   - Formatos numéricos brasileiros com 2, 3, 4 ou até 10 casas decimais (`1,0000`, `11,5900000000`, `1.234,56`) devem ser parseados sem perda de precisão, validando integridade de `grossAmountCents - discountAmountCents === payableAmountCents` (com tolerância de arredondamento consistente com a SEFAZ-CE ou regra explícita documentada).
2. **SEFAZ-PI com `Valor Aproximado dos Tributos` vazio em `abaTotaisHtml`:**
   - Na nota real testada, o campo `Valor Aproximado dos Tributos` em `abaTotaisHtml` veio vazio (`<span></span>`); nesse caso `taxAmountCents` deve assumir `0` (não falhar o parsing).
3. **SEFAZ-PI com `Meio de Pagamento` prefixado por código numérico:**
   - Ex.: `4 - Cartão de Débito` ou `17 - Pagamento Instantâneo (PIX)` → normalizar removendo prefixo `^\d+\s*-\s*` para manter labels limpos (`Cartão de Débito`, `Pagamento Instantâneo (PIX)`), e tratar `Troco` vazio como `changeAmountCents: null`.
4. **SEFAZ-PI com `Data de Emissão` já contendo offset `-03:00`:**
   - Ex.: `26/11/2026 23:22:42-03:00` → preservar o offset explícito (ou aplicar `-03:00` caso alguma nota venha sem offset) e derivar `issuedDate` na data civil brasileira (`2026-11-26`), evitando deslocamento de dia em UTC (`2026-11-27T02:22:42.000Z`).
5. **SEFAZ-PI com `cancelado: true` ou evento de cancelamento:**
   - Rejeitar com `422 FISCAL_NOTE_CANCELLED_OR_DENIED` mesmo quando o JSON vier com `HTTP 200` e abas HTML preenchidas.
6. **Chave de UF não suportada em `POST /fiscal-notes/preview` vs `import` vs `link`:**
   - `FiscalNoteQueryService.resolve` centraliza o parse da entrada; a captura de `FiscalNoteUnsupportedUfError` garante que a métrica `fiscal_notes.unsupported_uf.total` seja incrementada em todos os fluxos sem duplicar lógica.
7. **Timeout em cascata (API → Relay → SEFAZ):**
   - O Relay deve abortar a chamada à SEFAZ antes de a API abortar a chamada ao Relay (ex.: Relay `upstreamTimeoutMs` = `min(requestedTimeout, 6000ms)` enquanto a API usa `timeoutMs + relayOverheadMs`), garantindo que timeout da SEFAZ seja reportado como `UPSTREAM_TIMEOUT` (`failureOrigin: 'sefaz'`) em vez de parecer falha do Relay.
8. **Deploy da Release sem segredos da Vercel configurados ainda (ou falha no deploy do relay):**
   - Se o job `deploy-sefaz-relay` falhar no `backend-cd.yml`, o job `deploy-production` da VPS **não** deve rodar, impedindo que a API nova suba esperando uma UF/contrato ausente no relay.

## 7. Critérios de Aceitação

- [ ] `sefaz-relay/` existe no repositório com testes unitários passando, validação de segredo timing-safe, allowlist fechada para `UF 22` e `UF 23`, limite rígido de 1 MiB, timeout interno, `redirect: 'error'` e endpoint `GET /api/v1/health`.
- [ ] `POST /fiscal-notes/preview`, `POST /fiscal-notes/import` e `POST /transactions/:id/fiscal-note` aceitam e processam corretamente uma NFC-e do Piauí (UF `22`) tanto via URL de QR Code quanto via chave de 44 dígitos, sem armazenar PII do consumidor.
- [ ] Quando `FISCAL_NOTES_BR_RELAY_URL` + `FISCAL_NOTES_BR_RELAY_SECRET` estão configurados, tanto CE (`23`) quanto PI (`22`) passam pelo Relay BR enviando `X-Relay-Secret` e `X-Request-Id`; quando ausentes, ambos operam diretamente contra as SEFAZs.
- [ ] Falhas do Relay (`401`/`400`/`5xx`/rede) são diferenciadas de falhas da SEFAZ nos logs, métricas e alertas operacionais, sem envenenar o circuit breaker da SEFAZ em caso de misconfiguração `401`/`400`.
- [ ] Chaves válidas de UFs ainda não suportadas retornam `422 FISCAL_NOTE_UNSUPPORTED_UF` e incrementam `fiscal_notes.unsupported_uf.total` com `{ uf }`.
- [ ] `.github/workflows/backend-ci.yml` valida `sefaz-relay/` (typecheck, lint/format, build, testes) e `.github/workflows/backend-cd.yml` faz deploy controlado do `sefaz-relay` antes do `deploy-production` na `release: published`.
- [ ] A matriz das 27 UFs (`docs/fiscal-notes/reference/uf-support-matrix.md`), a documentação dedicada do `sefaz-relay` e o runbook de deploy/rollback estão completos e sincronizados com o código.
- [ ] Teste ao vivo validado na ponta real: **VPS (`danfy-oracle-machine`) → `sefaz-relay` (Vercel `gru1`) → SEFAZ-CE e SEFAZ-PI**, ambos retornando `200 OK` com dados completos.
