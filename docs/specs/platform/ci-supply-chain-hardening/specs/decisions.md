---
area: platform
feature: ci-supply-chain-hardening
type: spec-decisions
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/177
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions - Hardening De Supply Chain Da CI/CD E Vercel CLI

## DEC-001 - Fixar `vercel` Como `devDependency` Em `sefaz-relay/package.json` Em Vez De Instalação Global

Status: accepted

Decision:
Incluir `vercel` em `devDependencies` de `sefaz-relay/package.json` (com hashes SHA-512 em `sefaz-relay/package-lock.json`) e invocar `npx --no-install vercel` no job `deploy-sefaz-relay`.

Reason:
Elimina instalação transitiva não verificada durante o release e separa totalmente a etapa de instalação (`npm ci`, sem segredos) da etapa que recebe `VERCEL_TOKEN`.

Impact:
Atualizações da Vercel CLI passam a chegar via PR do Dependabot em `/sefaz-relay` com diff revisável no lockfile.

## DEC-002 - Adotar `zizmor` Na CI Para Garantir Hardening Contínuo Dos Workflows

Status: accepted

Decision:
Adicionar um job `Workflow security` em `backend-ci.yml` executando `zizmor` (fixado por SHA) sobre `.github/workflows/`.

Reason:
`zizmor` detecta especificamente riscos de supply chain em GitHub Actions — incluindo `unpinned-uses` (actions por tag) e `artipacked` (`persist-credentials` não desabilitado), que são exatamente os invariantes da issue `#177`, além de template injection e excesso de permissões.

Impact:
Qualquer PR futura que reintroduza uma action por tag ou omita `persist-credentials: false` falhará automaticamente na CI.
