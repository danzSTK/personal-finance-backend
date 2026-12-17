---
area: platform
feature: ci-supply-chain-hardening
type: spec-design
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/177
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
---

# Design - Hardening De Supply Chain Da CI/CD E Vercel CLI

## Arquivos E Componentes Tocados

1. **`sefaz-relay/package.json` e `sefaz-relay/package-lock.json`:**
   - Adicionar `"vercel": "68.0.0"` (ou versão exata compatível verificada no registro npm com Node 24) em `devDependencies` de `sefaz-relay/package.json` e atualizar `sefaz-relay/package-lock.json`.
   - Confirmar que `npm ci` funciona em `sefaz-relay/`, que `npx --no-install vercel --version` responde sem rede/instalação, e que `format:check`, `lint:check`, `typecheck`, `build` e `test` continuam passando.
2. **`.github/workflows/backend-cd.yml` (`deploy-sefaz-relay`):**
   - Step existente `Install dependencies` (`npm ci` em `sefaz-relay/`): não recebe `VERCEL_TOKEN`/`VERCEL_ORG_ID`/`VERCEL_PROJECT_ID`.
   - Step `Deploy to Vercel`: remover `npm install --global vercel@68.0.0` e substituir `vercel pull/build/deploy` por `npx --no-install vercel pull/build/deploy`.
3. **`.github/workflows/backend-ci.yml`:**
   - Substituir todas as 5 ocorrências de `actions/checkout@v7` por:
     ```yaml
     uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
     with:
       persist-credentials: false
     ```
   - Substituir todas as 4 ocorrências de `actions/setup-node@v6` por:
     ```yaml
     uses: actions/setup-node@249970729cb0ef3589644e2896645e5dc5ba9c38 # v6
     ```
   - Adicionar job `workflow-security` (ou incluir step dedicado em `quality` — job separado `Workflow security` dá visibilidade clara e roda rápido em ~10s) usando `zizmorcore/zizmor-action@<SHA>` (ou `rhysd/actionlint` + `zizmor` — verificando SHA exato no GitHub antes de escrever) com `permissions: { contents: read }`, auditando `.github/workflows/` e `.github/dependabot.yml`.
   - Adicionar `.github/zizmor.yml` apenas se necessário para configurar regras estritas (ex.: `unpinned-uses: error`, `artipacked: error`), verificando que todos os workflows existentes (`backend-ci.yml`, `backend-cd.yml`, `release-please.yml`, `production-connectivity.yml`) passam limpos sem falsos positivos.
4. **`.github/dependabot.yml`:**
   - Adicionar entrada `package-ecosystem: "npm"` para `directory: "/sefaz-relay"` seguindo o mesmo padrão de `/api` (`target-branch: "develop"`, agenda semanal segunda-feira `America/Fortaleza`, `open-pull-requests-limit: 2`, ignorando `semver-major`).
5. **Documentação:**
   - `docs/platform/ci-cd/continuous-delivery.md`: atualizar `deploy-sefaz-relay` para `npx --no-install vercel` via lockfile de `sefaz-relay/`.
   - `docs/platform/ci-cd/continuous-integration.md`: documentar fixação por SHA, `persist-credentials: false`, novo job `Workflow security` e Dependabot em `/sefaz-relay`.
   - `docs/platform/ci-cd/dependency-updates.md` e `docs/fiscal-notes/reference/sefaz-relay-contract-and-operations.md`: alinhar ecossistemas e invocação da Vercel CLI.

## Estratégia De Validação

- Validar localmente em `sefaz-relay/`: `npm ci`, `npm run format:check`, `npm run lint:check`, `npm run typecheck`, `npm run build`, `npm test` e `npx --no-install vercel --version`.
- Validar todos os workflows com `zizmor` (ou execução real na CI da PR) e testar localmente que introduzir uma action por tag ou remover `persist-credentials: false` faz a análise falhar.
- Verificar `grep -n "npm install --global" .github/workflows/*.yml` vazio.
