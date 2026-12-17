---
area: platform
feature: runtime-image-hardening
type: spec-requirements
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/179
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../deploy.md
  - ../../../../platform/ci-cd/continuous-delivery.md
  - ../../../../architecture/compatibility.md
  - ../../../../security/README.md
---

# Requirements - Hardening Da Imagem De Runtime E Remoção Do `.trivyignore`

## Estado De Aprovação

Aprovada pelo responsável pelo produto em 2026-12-17. Cobre a issue `#179`.

## Contexto

- `api/Dockerfile` atualmente:
  - copia `dist` com `--chown=app:app` (deixando o código executável gravável pelo usuário de runtime `app`);
  - instala `npm@11.21.3` globalmente e executa `npm ci --omit=dev` no estágio final como `root` com lifecycle scripts habilitados (disparando `@scarf/scarf` e deixando cache `/root/.npm`);
  - referencia imagens base por tag mutável (`node:24-alpine`, `redis:7-alpine`, `postgres:16`);
  - exige `.trivyignore` com 22 CVEs globais sem escopo nem expiração exclusivamente por causa do `tar` embutido no `npm` global.
- O único motivo da permanência do `npm` na imagem final era o uso de `npm run migration:run:prod` e `npm run health:worker` (documentado em `container-publication` DEC-008).
- **Descoberta crítica de coordenação (`danfy-infra`):** em produção, `danzSTK/danfy-infra` ainda invoca `npm run migration:run:prod` (`tools/danfy-backend-deploy/bin/danfy-backend-deploy:305`) e `npm run health:worker` (`:315` e `environments/production/compose.production.yml:74`).

## Escopo

- Tornar `/app/dist` (e `/app/node_modules`) imutáveis para o usuário de runtime `app` (`root:root`, somente leitura).
- Separar instalação de dependências de produção em estágio `prod-deps` com `SCARF_ANALYTICS=false` e `npm ci --omit=dev --ignore-scripts`, validando runtime de dependências nativas (`sharp`) em Alpine.
- Remover `npm`, `npx`, `corepack` e `yarn` da imagem final de produção.
- Substituir invocações de `npm` em `docker-compose.yml` e `.github/workflows/backend-ci.yml` (`container-smoke`) por `node` direto (`node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js` e `node dist/worker-health.js`).
- Fixar imagens base por digest `@sha256:...` (manifest list multi-arch) em `api/Dockerfile`, `docker-compose.yml`, `docker-compose.dev.yml` e `.github/compose/backend-ci.override.yml`.
- Remover `.trivyignore` (e referência em `backend-cd.yml`) validando com Trivy que não há vulnerabilidades `HIGH`/`CRITICAL` corrigíveis.
- Documentar o pré-requisito obrigatório de coordenação com `danfy-infra` antes do próximo release em produção (`DEPLOY-COMPAT-001` / `docs/deploy.md` / `docs/platform/ci-cd/continuous-delivery.md`).

## Fora De Escopo

- Alterar o repositório `danfy-infra` dentro desta PR do backend (deve ocorrer em PR dedicada no `danfy-infra` e `provision-backend-host` na VM **antes** da release de produção da imagem sem `npm`).

## Requisitos

- **R1.** `WHEN` o container de produção executar como usuário `app`, `THE SYSTEM SHALL` impedir escrita em `/app/dist` (`test ! -w /app/dist` passa) e em `/app/node_modules`, mantendo leitura/execução normais.
- **R2.** `THE SYSTEM SHALL` instalar dependências de produção em estágio separado com `SCARF_ANALYTICS=false` e `npm ci --omit=dev --ignore-scripts`, garantindo que `sharp`, `typeorm` e `geoip-lite` funcionem normalmente na imagem final.
- **R3.** `THE SYSTEM SHALL` remover `npm`, `npx`, `corepack` e `yarn` da imagem final (`command -v npm`, `npx`, `corepack` falham).
- **R4.** `THE SYSTEM SHALL` executar migrations e worker health check via `node` direto em `docker-compose.yml` e `backend-ci.yml`:
  - migrations: `node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js`
  - worker health: `node dist/worker-health.js` (com `PROCESS_ROLE=worker`)
- **R5.** `THE SYSTEM SHALL` fixar todas as imagens base de `api/Dockerfile`, `docker-compose.yml`, `docker-compose.dev.yml` e `.github/compose/backend-ci.override.yml` por digest multi-arquitetura (`@sha256:...`), mantendo comentários/tags compatíveis com Dependabot (`docker` e `docker-compose`).
- **R6.** `THE SYSTEM SHALL` remover `.trivyignore` (ou, se restar alguma exceção estritamente inevitável no OS/runtime, registrá-la com escopo, justificativa e data de expiração) e validar com Trivy (`HIGH,CRITICAL`, `--ignore-unfixed`) passando com exit code `0`.
- **R7.** `THE SYSTEM SHALL` registrar o contrato de rollout em duas etapas (`danfy-infra` → release backend) em `docs/architecture/compatibility.md`, `docs/deploy.md`, `docs/platform/ci-cd/continuous-delivery.md` e `docs/getting-started.md`.

## Casos Limite

- **Multi-arquitetura (`linux/amd64` + `linux/arm64`):** os digests `@sha256:...` fixados DEVEM ser o digest da **manifest list** multi-arch (não o digest específico de `amd64`), para que o build ARM64 no `backend-cd.yml` e a VM Oracle ARM64 funcionem sem erro.
- **Binários nativos (`sharp`):** validar dentro do container construído com `--ignore-scripts` que `require('sharp')` processa uma imagem real sem erro de módulo nativo ausente.
- **Rollback de imagem no servidor:** atualizar `danfy-infra` para usar `node` primeiro é 100% retrocompatível com a imagem atual (`v0.4.x`, que já tem `node`, `dist/worker-health.js` e `node_modules/typeorm/cli.js`), garantindo rollback seguro em qualquer ordem após o Passo 1.

## Critérios De Aceite

- `docker run --rm --user app <img-teste> sh -c 'test ! -w /app/dist'` passa.
- `docker run --rm <img-teste> sh -c '! command -v npm && ! command -v npx && ! command -v corepack'` passa.
- Teste de `sharp` dentro do container construído passa.
- `Container smoke test` (Compose validation, loopback ports, build, migrations via `node`, API readiness, worker health via `node`) passa 100%.
- Scan Trivy (`HIGH,CRITICAL`, `ignore-unfixed`) sobre a imagem construída passa sem `.trivyignore`.
- Todas as imagens base em Dockerfile e Compose usam `@sha256:...` (manifest list).
