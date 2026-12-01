---
area: fiscal-notes
type: spec-tasks
status: implemented
issue: 147
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks — SEFAZ-PI (UF 22), SEFAZ BR Relay e Matriz Multi-UF

## Wave 1 — Micro-serviço `sefaz-relay/` (Vercel `gru1` + núcleo agnóstico)

- [x] 1. Inicializar estrutura do pacote `sefaz-relay/` (`package.json`, `tsconfig.json`, `vercel.json` travado em `gru1`, scripts de `typecheck`, `lint/format`, `test` e `README.md`).
- [x] 2. Implementar núcleo puro em `sefaz-relay/src/core/`:
  - `relay.contract.ts` (tipos `v1`, códigos de erro e envelopes `failureOrigin: 'sefaz' | 'relay'`).
  - `relay.auth.ts` (validação timing-safe de `X-Relay-Secret`, fail-closed se segredo ausente ou `< 32` chars).
  - `relay.allowlist.ts` (validação estrita de payload e mapeamento fechado de URL/método/headers para `UF 23` `qrcode_v2`/`qrcode_v3` e `UF 22` `key_lookup`, nunca aceitando URL arbitrária).
  - `relay.http.ts` (`fetch` nativo Node 24 com `redirect: 'error'`, timeout interno configurável e leitura em streaming limitada a `1_048_576` bytes).
  - `relay.handler.ts` (orquestração do request, logs JSON Zero-PII correlacionados por `X-Request-Id` e health payload).
- [x] 3. Implementar adaptadores finos da Vercel em `sefaz-relay/api/v1/sefaz-relay.ts` e `sefaz-relay/api/v1/health.ts`.
- [x] 4. Escrever testes unitários completos em `sefaz-relay/test/relay.handler.spec.ts` (auth `401`/`500`, método `405`, allowlist/anti-SSRF `400`, CE v2/v3, PI `key_lookup`, `upstreamStatus` `200`/`404`/`503`, `UPSTREAM_TIMEOUT`, `UPSTREAM_RESPONSE_TOO_LARGE`, `UPSTREAM_NETWORK_ERROR`, `GET /api/v1/health`).

## Wave 2 — Transporte Relay BR, Configuração e Observabilidade na Danfy API (`api/`)

- [x] 5. Estender `api/src/config/fiscal-notes.config.ts`, `.env.exemple` e `api/src/config/fiscal-notes.config.spec.ts` com `FISCAL_NOTES_SEFAZ_PI_BASE_URL`, `FISCAL_NOTES_BR_RELAY_URL`, `FISCAL_NOTES_BR_RELAY_SECRET`, `FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS` e regra Joi `.and('FISCAL_NOTES_BR_RELAY_URL', 'FISCAL_NOTES_BR_RELAY_SECRET')`.
- [x] 6. Atualizar erros e constantes de domínio/aplicação em `api/src/modules/fiscal-notes/`:
  - Adicionar `PI: '22'` em `FiscalNoteSupportedUfs` e `SEFAZ_PI_ALLOWED_HOSTS` em `FISCAL_NOTE_ALLOWED_HOSTS_BY_UF`.
  - Expor `readonly uf: string` em `FiscalNoteUnsupportedUfError`.
  - Adicionar `failureOrigin?: 'sefaz' | 'relay'` em `SefazTemporarilyUnavailableError` e `SefazTimeoutError`, e criar `SefazRelayMisconfiguredError`.
  - Adicionar `FiscalNoteMetricNames.UNSUPPORTED_UF_TOTAL`, `FiscalNoteQueryOutcomes.RELAY_ERROR`, `FiscalNoteLogEvents.FISCAL_NOTE_RELAY_MISCONFIGURED` e `FiscalNoteAlertKeys.sefazRelayMisconfigured`.
- [x] 7. Implementar `SefazRelayHttpClient` (`api/src/modules/fiscal-notes/infrastructure/http/sefaz-relay.http-client.ts`) com propagação de `X-Request-Id`, envio de `X-Relay-Secret`, limite de 1 MiB, mapeamento de envelopes e testes unitários (`sefaz-relay.http-client.spec.ts`).
- [x] 8. Integrar `SefazRelayHttpClient` em `SefazCeHttpClient` (roteando pelo relay quando habilitado e mantendo modo direto quando desabilitado) e atualizar `sefaz-ce.http-client.spec.ts`.
- [x] 9. Atualizar `FiscalNoteQueryService` e `fiscal-note-query.service.spec.ts`:
  - Incrementar `fiscal_notes.unsupported_uf.total{uf}` ao rejeitar `FiscalNoteUnsupportedUfError`.
  - Tratar `SefazRelayMisconfiguredError` com log `error` + alerta `CRITICAL` `FISCAL_NOTE_RELAY_MISCONFIGURED`, `outcome: 'relay_error'`, sem `recordFailure` e liberando probe se `HALF_OPEN`.
  - Enriquecer logs de falha com `failureOrigin` (`'relay' | 'sefaz'`) e ajustar `maxRequestWindowMs` do probe lock quando o relay estiver ativo.

## Wave 3 — Provider SEFAZ-PI (UF `22`) e Testes Unitários/E2E/Integração

- [x] 10. Implementar `SefazPiHttpClient` (`api/src/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.http-client.ts`) com suporte a Relay BR e modo direto, tratamento de `404` → `FiscalNoteSefazNotFoundError` (sem retry), retries em `502`/`503`/`504`, limite de 1 MiB e testes unitários (`sefaz-pi.http-client.spec.ts`).
- [x] 11. Implementar `SefazPiParser` (`sefaz-pi.parser.ts`, `parserVersion = 'sefaz-pi-json-v1'`) usando `cheerio` apenas sobre `abaNfeHtml`, `abaEmitenteHtml`, `abaProdutosServicosHtml`, `abaTotaisHtml` e `abaCobrancaHtml` (descartando `abaDestinatarioRemetenteHtml`, `abaInformacoesAdicionaisHtml` e `abaCupomHtml`), com fixtures sanitizadas e testes unitários (`sefaz-pi.parser.spec.ts`).
- [x] 12. Implementar `SefazPiProvider` (`sefaz-pi.provider.ts`), registrar em `FiscalNotesModule` (`FISCAL_NOTE_PROVIDERS_TOKEN`) e atualizar `fiscal-note-input.vo.spec.ts` + `sefaz-pi.provider.spec.ts`.
- [x] 13. Estender `api/test/fiscal-notes.e2e-spec.ts` (preview + import de NFC-e UF `22` e erro `422` de UF não suportada) e `api/test/fiscal-notes.integration-spec.ts` (persistência real em PostgreSQL com `source_uf = '22'` + isolamento do circuit breaker Redis entre UF `23` e UF `22`).

## Wave 4 — CI/CD Controlado e Documentação Completa

- [x] 14. Atualizar `.github/workflows/backend-ci.yml` adicionando `sefaz-relay/**` aos `paths` e criando o job `sefaz-relay-quality`.
- [x] 15. Atualizar `.github/workflows/backend-cd.yml` adicionando o job `deploy-sefaz-relay` (disparado apenas por `release: published` não-prerelease, executando testes do relay, deploy na Vercel `gru1` e verificação de `/api/v1/health`) como pré-requisito de `deploy-production`.
- [x] 16. Criar documentação dedicada e matriz multi-UF:
  - `docs/fiscal-notes/decisions/sefaz-br-relay-architecture.md`
  - `docs/fiscal-notes/reference/sefaz-relay-contract-and-operations.md` (incluindo guia completo de setup inicial Vercel, desativação de auto-deploy por push, secrets no Bitwarden + GitHub Actions, processo de release/deploy controlado, adição de novas UFs e rollback)
  - `docs/fiscal-notes/reference/uf-support-matrix.md` (Tiers A/B/C/D, protocolo de diagnóstico e tabela das 27 UFs)
- [x] 17. Sincronizar toda a documentação viva impactada:
  - `docs/fiscal-notes/README.md`, `concepts/input-and-provider-strategy.md`, `flows/preview-and-resilience.md`, `reference/http-and-error-contracts.md`
  - `docs/integrations/fiscal-notes/README.md`, `docs/integrations/errors.md`
  - `docs/configuration.md`, `docs/deploy.md`
  - `docs/platform/ci-cd/continuous-integration.md`, `docs/platform/ci-cd/continuous-delivery.md`
  - `docs/tests/e2e/fiscal-notes.md`, `docs/tests/integration/fiscal-notes.md`
  - `api/src/modules/fiscal-notes/AGENTS.md`

## Wave 5 — Validação Completa e Smoke Test Real

- [x] 18. Executar todas as validações locais em Node 24 (`sefaz-relay`: typecheck + tests; `api/`: `format:check`, `lint:check`, `typecheck`, `build`, `npm test`, `npm run test:e2e`, `test/fiscal-notes.integration-spec.ts`).
- [x] 19. Validar ao vivo o `sefaz-relay` em `gru1` (Vercel) a partir da VPS (`danfy-oracle-machine`) contra SEFAZ-CE (`23`) e SEFAZ-PI (`22`), além de `401` sem segredo e `400` para UF inválida.
- [ ] 20. Abrir PR vinculada à Issue `#147` (`Closes #147` + vínculo no painel `Development`), acompanhar CI e code review.
