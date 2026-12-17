---
area: platform
feature: runtime-image-hardening
type: spec-decisions
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/179
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions - Hardening Da Imagem De Runtime E Remoção Do `.trivyignore`

## DEC-001 - Manter `node:24-alpine` Removendo `npm`/`corepack`/`yarn` Em Vez De Migrar Para Distroless

Status: accepted

Decision:
Manter `node:24-alpine` (fixada por digest multi-arch) como imagem final, removendo explicitamente `/usr/local/lib/node_modules/npm`, `corepack`, `yarn` e seus binários, em vez de migrar para imagem distroless Debian neste momento.

Reason:
Preserva compatibilidade imediata de `sharp` (`linuxmusl` em `amd64` e `arm64`), elimina todos os 22 CVEs do `tar` embutido no `npm`, remove a necessidade do `.trivyignore` e evita risco de incompatibilidade de libc/shared libs ou quebra do `docker exec` de diagnóstico operacional.

Impact:
Imagem final enxuta, imutável para `USER app`, sem `npm` e com Trivy verde sem exceções globais. Substitui `DEC-008` de `container-publication`.

## DEC-002 - Rollout Em Duas Etapas Com `danfy-infra` Antes Do Release De Produção

Status: accepted

Decision:
Exigir a atualização de `danfy-backend-deploy` e `compose.production.yml` no repositório `danfy-infra` (trocando `npm run migration:run:prod` e `npm run health:worker` pelos comandos `node` diretos) e provisionamento da VM **antes** de promover esta imagem para produção.

Reason:
Os comandos `node` diretos já funcionam na imagem atual (`v0.4.x`) e na nova imagem sem `npm`. Inverter essa ordem quebraria o deploy e o healthcheck do worker em produção.

Impact:
Zero downtime no deploy e rollback 100% preservado para `v0.4.x` mesmo após a remoção do `npm`.
