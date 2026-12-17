---
area: platform
feature: runtime-image-hardening
type: spec-tasks
status: current
last_reviewed: 2026-12-17
issue: https://github.com/danzSTK/personal-finance-backend/issues/179
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Hardening Da Imagem De Runtime E Remoção Do `.trivyignore`

- [x] 1. Consultar digests multi-arquitetura (`manifest list` `@sha256:...`) para `node:24-alpine`, `redis:7-alpine` e `postgres:16`.
- [x] 2. Reescrever `api/Dockerfile` com 3 estágios (`builder`, `prod-deps` com `--ignore-scripts` + `SCARF_ANALYTICS=false`, `production` sem `npm`/`npx`/`corepack`/`yarn` e com `/app/dist` e `/app/node_modules` somente leitura para `USER app`).
- [x] 3. Fixar digests `@sha256:...` em `docker-compose.yml`, `docker-compose.dev.yml` e `.github/compose/backend-ci.override.yml`, e atualizar o healthcheck do worker em `docker-compose.yml` para `["CMD", "node", "dist/worker-health.js"]`.
- [x] 4. Atualizar `.github/workflows/backend-ci.yml` (`container-smoke`) para executar migrations e worker health via `node` direto.
- [x] 5. Remover `.trivyignore` e o parâmetro `trivyignores` de `.github/workflows/backend-cd.yml` (validando antes com Trivy que há 0 vulns `HIGH`/`CRITICAL` corrigíveis).
- [x] 6. Validar container construído localmente: `test ! -w /app/dist`, ausência de `npm`/`npx`/`corepack`, execução real de `sharp`, `Container smoke test` completo e scan Trivy sem `.trivyignore`.
- [x] 7. Atualizar `docs/deploy.md`, `docs/getting-started.md`, `docs/platform/ci-cd/continuous-delivery.md`, `docs/specs/platform/container-publication/specs/decisions.md` (supersede DEC-008), `docs/security/README.md` e `docs/architecture/compatibility.md` (`DEPLOY-COMPAT-001`, documentando pré-requisito no `danfy-infra`).
- [ ] 8. *(Coordenado em `danzSTK/danfy-infra` antes do release de produção)* Atualizar `danfy-backend-deploy` e `compose.production.yml` para `node` direto e executar `provision-backend-host` na VM.
