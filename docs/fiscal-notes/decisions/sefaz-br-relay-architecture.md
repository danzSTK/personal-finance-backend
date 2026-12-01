---
area: fiscal-notes
type: decision
status: current
related:
  - ../concepts/input-and-provider-strategy.md
  - ../flows/preview-and-resilience.md
  - ../reference/sefaz-relay-contract-and-operations.md
  - ../reference/uf-support-matrix.md
  - ./reusable-redis-circuit-breaker.md
  - ../../platform/ci-cd/continuous-delivery.md
  - ../../specs/fiscal-notes/sefaz-pi-br-relay/specs/decisions.md
  - ../../../sefaz-relay/README.md
---

# Rotear Todas as UFs Suportadas por um SEFAZ BR Relay Autenticado em Produção

## Decisão

Introduzir o micro-serviço `sefaz-relay/` (TypeScript, Node.js 24, sem dependências de runtime) como transporte regional no Brasil entre a Danfy API e as SEFAZs estaduais, com as seguintes regras:

- **Todas as UFs suportadas (`23` CE e `22` PI, e futuras) passam pelo relay quando ele está configurado.** A API ativa o relay exclusivamente quando `FISCAL_NOTES_BR_RELAY_URL` **e** `FISCAL_NOTES_BR_RELAY_SECRET` estão definidas; sem elas (desenvolvimento local no Brasil) os clientes HTTP chamam as SEFAZs diretamente. A configuração parcial falha no boot (Joi).
- **Hospedagem inicial na Vercel `gru1` (São Paulo)**, com núcleo puro em `sefaz-relay/src/core/` e adaptadores finos em `sefaz-relay/api/v1/*.ts`, para permitir um adaptador AWS Lambda `sa-east-1` (Issue `#148`) sem reescrever regras, testes ou o cliente da API.
- **Allowlist fechada por UF e operação.** O relay nunca aceita `url`, `host` ou `path` do cliente; monta o destino a partir de constantes internas (`qrcode_v2`/`qrcode_v3` para CE, `key_lookup` para PI), com `redirect: 'error'`, limite de resposta de 1 MiB e corpo de requisição de até 4 KiB.
- **Autenticação por segredo compartilhado** (`X-Relay-Secret`, comparação timing-safe, mínimo de 32 caracteres, falha fechada com `500 RELAY_NOT_CONFIGURED` se o segredo do relay estiver ausente/curto).
- **Envelope JSON explícito.** O relay responde `200` sempre que **ele** executou a tentativa contra a SEFAZ (`ok: true` com `upstreamStatus`/`body`, ou `ok: false` com `failureOrigin: 'sefaz'`). `400`/`401`/`405`/`413`/`500` indicam falha do próprio relay (`failureOrigin: 'relay'`).
- **Deploy controlado pela release** (`release: published` não-prerelease em `backend-cd.yml`), com o auto-deploy por push da Vercel desativado. O job `deploy-sefaz-relay` é pré-requisito (`needs`) de `deploy-production`.
- **Contrato `v1` estritamente aditivo**, para que relay novo atenda API antiga (rollout e rollback da API) e API nova.

O contrato, as variáveis e o runbook estão em [SEFAZ Relay: Contrato e Operação](../reference/sefaz-relay-contract-and-operations.md).

## Motivos

1. **Geo-blocking da SEFAZ-PI contra a VPS.** A SEFAZ-PI responde a partir do Brasil (PC local e `Vercel gru1`), mas o WAF do portal encerra imediatamente a conexão originada na VPS de produção (Oracle Cloud Ashburn, EUA). Sem um ponto de saída brasileiro a UF `22` não poderia ser atendida em produção.
   - *Alternativa descartada — mover a VPS para o Brasil:* custo e risco de migração de toda a stack (PostgreSQL, Redis, API, worker) para destravar uma única integração.
   - *Alternativa descartada — proxy/VPN genérico:* abriria um canal de saída sem allowlist; o relay restringe destino, método e payload por UF/operação.
2. **Rotear também a SEFAZ-CE (blindagem preventiva e latência).** A SEFAZ-CE funciona direto da VPS, mas respondeu mais rápido saindo de São Paulo nos testes manuais que antecederam a spec (≈ 264 ms via `gru1` contra ≈ 978 ms direto da VPS). Se o portal passar a bloquear IPs estrangeiros, a produção não sofre indisponibilidade.
   - *Alternativa descartada — relay apenas para o PI:* manteria dois caminhos produtivos (direto e relay) com observabilidade, timeouts e proteções anti-SSRF distintos, e deixaria o CE exposto ao mesmo risco geográfico.
3. **Distinguir falha do relay de falha da SEFAZ.** Se o relay repassasse o status HTTP da SEFAZ, um `502`/`503` da plataforma de hospedagem seria indistinguível de um `503` da SEFAZ, e um `401` de segredo desalinhado pareceria erro estadual. O envelope (`ok`/`failureOrigin`) preserva a classificação (`HTTP_ERROR`, `TIMEOUT`, `RESPONSE_TOO_LARGE`, `NETWORK_ERROR`) e adiciona `failureOrigin` aos logs.
4. **Misconfiguração não pode envenenar o Circuit Breaker.** `401`/`400` do relay (segredo desalinhado ou contrato inválido) viram `SefazRelayMisconfiguredError`: log `error` `FISCAL_NOTE_RELAY_MISCONFIGURED`, alerta `CRITICAL`, métrica `outcome: 'relay_error'`, **sem** `recordFailure` (libera a sonda se o circuito estiver `HALF_OPEN`). Do contrário, um deploy com segredo errado abriria o circuito das UFs `22` e `23` sem que a SEFAZ tivesse falhado. Já indisponibilidade do relay (`5xx`, timeout, rede) conta como falha de infraestrutura da UF, pois impede de fato as consultas.
5. **Deploy atômico com a release.** O relay é parte do contrato de produção: uma API que roteia pela UF `22` precisa encontrar o relay já atualizado. Acoplar o deploy ao mesmo gatilho imutável da API (`vX.Y.Z`) garante a ordem relay → API e aborta o deploy da VPS se o relay ou seu `/api/v1/health` falhar.
   - *Alternativa descartada — auto-deploy por push da Vercel:* publicaria a cada merge em `main`, fora do ciclo de releases, e permitiria relay novo e API antiga (ou o inverso) divergirem sem controle.
6. **Núcleo agnóstico no mesmo repositório.** Manter `sefaz-relay/` em `personal-finance-backend` versiona atomicamente contrato, allowlist e clientes da API na mesma PR e evita um repositório extra para poucas centenas de linhas.
   - *Alternativa descartada — repositório separado:* exigiria coordenar duas releases para qualquer mudança de contrato.

## Trade-offs e Riscos Aceitos

- **Novo ponto único de falha e salto de rede.** Todo cache miss em produção depende do relay (Vercel). Mitigações: timeout interno do relay (`6000 ms` padrão, teto `8000 ms`) menor que o timeout da API; `X-Request-Id` propagado para correlação; Circuit Breaker por UF; rollback independente do relay pela Vercel sem tocar a VPS.
- **Latência adicional no caminho feliz da API.** O timeout por tentativa da API passa a ser `FISCAL_NOTES_HTTP_TIMEOUT_MS + FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS` (`7000 + 2000 = 9000 ms` por padrão) e o `probeLockTtlSeconds` do Circuit Breaker é dimensionado com esse valor (`24 s` com relay contra `20 s` direto).
- **Dependência de um provedor serverless e de um segredo compartilhado.** O segredo vive no Bitwarden e é replicado à Vercel e à VPS; a rotação exige atualizar os três destinos e fazer redeploy do relay (ver runbook). A migração para AWS Lambda `sa-east-1` (`#148`) está fora desta decisão e deve preservar o contrato `v1`.
- **Zero-PII preservado.** O relay trafega o corpo bruto da SEFAZ apenas em memória e responde ao chamador; seus logs contêm somente `event`, `requestId`, `uf`, `operation`, `upstreamStatus`, `errorCode`, `durationMs` e `region`. A sanitização LGPD (descarte do bloco `Consumidor` e das abas não estruturadas do PI) continua exclusiva dos parsers da API.
- **O relay não enxerga `/health` da API.** Assim como a SEFAZ, o estado do relay nunca entra em `/health/liveness` nem `/health/readiness` (ver [Circuit Breaker distribuído](./reusable-redis-circuit-breaker.md)).
