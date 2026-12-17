---
area: platform
feature: ci-supply-chain-hardening
type: spec-tasks
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/177
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Hardening De Supply Chain Da CI/CD E Vercel CLI

- [ ] 1. Adicionar `vercel` fixada em `sefaz-relay/package.json` (`devDependencies`) e atualizar `sefaz-relay/package-lock.json`, validando `npm ci`, scripts de qualidade e `npx --no-install vercel --version`.
- [ ] 2. Atualizar `.github/workflows/backend-cd.yml` (`deploy-sefaz-relay`) removendo `npm install --global vercel@...` e usando `npx --no-install vercel`.
- [ ] 3. Fixar todas as actions de `.github/workflows/backend-ci.yml` por SHA completo (com comentário de versão) e adicionar `persist-credentials: false` em todos os `actions/checkout`.
- [ ] 4. Adicionar job de análise estática de workflows (`zizmor` fixado por SHA) em `.github/workflows/backend-ci.yml` e validar que todos os workflows em `.github/workflows/*.yml` passam limpos (e falham em violações).
- [ ] 5. Adicionar monitoramento `npm` de `/sefaz-relay` em `.github/dependabot.yml`.
- [ ] 6. Atualizar `docs/platform/ci-cd/continuous-delivery.md`, `docs/platform/ci-cd/continuous-integration.md`, `docs/platform/ci-cd/dependency-updates.md` e `docs/fiscal-notes/reference/sefaz-relay-contract-and-operations.md`.
