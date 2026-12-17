---
area: platform
feature: runtime-image-hardening
type: spec-design
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/179
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/compatibility.md
---

# Design - Hardening Da Imagem De Runtime E Remoção Do `.trivyignore`

## 1. Novo `api/Dockerfile` (3 Estágios)

```dockerfile
FROM node:24-alpine@sha256:<multiarch-manifest-list-digest> AS builder
WORKDIR /app
ENV SCARF_ANALYTICS=false
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:24-alpine@sha256:<multiarch-manifest-list-digest> AS prod-deps
WORKDIR /app
ENV NODE_ENV=production
ENV SCARF_ANALYTICS=false
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:24-alpine@sha256:<multiarch-manifest-list-digest> AS production
WORKDIR /app
ENV NODE_ENV=production
ENV SCARF_ANALYTICS=false
RUN apk upgrade --no-cache \
  && addgroup -S app \
  && adduser -S app -G app \
  && rm -rf \
    /usr/local/lib/node_modules/npm \
    /usr/local/lib/node_modules/corepack \
    /opt/yarn* \
    /usr/local/bin/npm \
    /usr/local/bin/npx \
    /usr/local/bin/corepack \
    /usr/local/bin/yarn \
    /usr/local/bin/yarnpkg
COPY --from=prod-deps /app/package.json ./package.json
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
USER app
CMD ["node", "--max-old-space-size=400", "dist/main.js"]
```

- **Por que copiar `package.json`?** Permite resolução ESM/CJS e metadados de pacote se algum módulo consultar, mantendo somente leitura (`root:root`).
- **Por que `builder` e `prod-deps` usam `--ignore-scripts`?** Bloqueia execução de lifecycle scripts (`@scarf/scarf` e quaisquer scripts transitivos) como `root` durante o build. Validar no build que `@nestjs/cli` (`nest build`) e `sharp` funcionam 100% com `--ignore-scripts` (se alguma devDependency estritamente necessária exigir script no `builder`, documentar em `decisions.md`, mantendo `prod-deps` estritamente com `--ignore-scripts`).
- **Propriedade dos arquivos:** `COPY` sem `--chown` grava tudo como `root:root` (`0755`/`0644`), tornando `/app/dist` e `/app/node_modules` somente leitura para `USER app`.

## 2. Digests Multi-Arch No Dockerfile E Compose

Obter digests reais de **manifest list** (`docker buildx imagetools inspect` ou Docker Hub API) na etapa de implementação:
- `api/Dockerfile`: `node:24-alpine@sha256:<digest>`
- `docker-compose.yml`: `redis:7-alpine@sha256:<digest>` (nos serviços `redis` e `bullmq-redis`)
- `docker-compose.dev.yml`: `postgres:16@sha256:<digest>` (ou `postgres:16-alpine` se já for `postgres:16` — manter o tag exato atual `postgres:16@sha256:<digest>`)
- `.github/compose/backend-ci.override.yml`: `postgres:16@sha256:<digest>`

O formato `imagem:tag@sha256:<digest>` é nativamente reconhecido pelo Dependabot (`docker` e `docker-compose`), que atualiza tanto a tag quanto o digest automaticamente.

## 3. Substituição Dos Comandos `npm` Nos Containers

- `docker-compose.yml` (`worker.healthcheck`):
  - De: `test: ["CMD", "npm", "run", "health:worker"]`
  - Para: `test: ["CMD", "node", "dist/worker-health.js"]` (`PROCESS_ROLE: worker` já está definido no `environment` do serviço `worker`).
- `.github/workflows/backend-ci.yml` (`container-smoke`):
  - Migration: `run --rm --no-deps api node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js`
  - Worker health: `exec --no-TTY worker node dist/worker-health.js`
- `api/package.json`: manter scripts `migration:run:prod` e `health:worker` para uso local no host (fora do container).

## 4. Remoção De `.trivyignore` E Ajuste No `backend-cd.yml`

- Remover o arquivo `.trivyignore`.
- Em `.github/workflows/backend-cd.yml` (`build-and-scan`), remover a linha `trivyignores: .trivyignore` (evita erro se o `trivy-action` exigir que o caminho informado exista).

## 5. Coordenação De Rollout Em Duas Etapas (`danfy-infra` ↔ Backend)

| Etapa | Repositório / Ação | Compatível com Code N (`v0.4.x`)? | Compatível com Code N+1 (sem `npm`)? |
| --- | --- | --- | --- |
| **Passo 1 (pré-requisito antes do release)** | PR no `danfy-infra` trocando `npm run migration:run:prod` e `npm run health:worker` por `node ...` em `danfy-backend-deploy` e `compose.production.yml` + `provision-backend-host` na VM | **Sim** (`v0.4.x` já possui `node`, `dist/worker-health.js` e `node_modules/typeorm/cli.js`) | **Sim** |
| **Passo 2 (release do backend)** | Publicar release com a imagem endurecida sem `npm` e sem `.trivyignore` | N/A | **Sim** (e rollback para `v0.4.x` continua 100% compatível com o Passo 1!) |

Registrar essa matriz em `docs/architecture/compatibility.md` (`DEPLOY-COMPAT-001` ou seção operacional) e atualizar `docs/specs/platform/container-publication/specs/decisions.md` (superseding DEC-008).

## Estratégia De Validação

1. Build local da imagem + verificação:
   - `docker run --rm --user app <img-teste> sh -c 'test ! -w /app/dist && test ! -w /app/node_modules'`
   - `docker run --rm <img-teste> sh -c '! command -v npm && ! command -v npx && ! command -v corepack && ! command -v yarn'`
   - `docker run --rm <img-teste> node -e "const sharp = require('sharp'); sharp({create:{width:4,height:4,channels:4,background:{r:0,g:0,b:0,alpha:1}}}).webp().toBuffer().then(b => console.log('sharp-ok', b.length))"`
2. Rodar o `Container smoke test` completo localmente (build, postgres/redis, migration via `node`, API readiness, worker health via `node`).
3. Executar Trivy (`docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 <img-teste>`) sem `.trivyignore` e confirmar saída `0`.
