---
area: platform
feature: ci-supply-chain-hardening
type: spec-tasks
status: current
last_reviewed: 2026-12-17
issue: https://github.com/danzSTK/personal-finance-backend/issues/177
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Hardening De Supply Chain Da CI/CD E Vercel CLI

- [x] 1. Adicionar `vercel` fixada em `sefaz-relay/package.json` (`devDependencies`) e atualizar `sefaz-relay/package-lock.json`, validando `npm ci`, scripts de qualidade e `npx --no-install vercel --version`.
- [x] 2. Atualizar `.github/workflows/backend-cd.yml` (`deploy-sefaz-relay`) removendo `npm install --global vercel@...` e usando `npx --no-install vercel`.
- [x] 3. Fixar todas as actions de `.github/workflows/backend-ci.yml` por SHA completo (com comentário de versão) e adicionar `persist-credentials: false` em todos os `actions/checkout`.
- [x] 4. Adicionar job de análise estática de workflows (`workflow-security` com `zizmor` fixado por SHA) em `.github/workflows/backend-ci.yml`.
- [x] 5. Adicionar monitoramento `npm` de `/sefaz-relay` (e `cooldown: 7` dias) em `.github/dependabot.yml`.
- [x] 6. Atualizar `docs/platform/ci-cd/continuous-delivery.md`, `docs/platform/ci-cd/continuous-integration.md`, `docs/platform/ci-cd/dependency-updates.md`, `docs/fiscal-notes/reference/sefaz-relay-contract-and-operations.md` e `docs/security/README.md`.
- [ ] 7. *(Validação em CI na PR)* Confirmar na execução real do job `workflow-security` (`zizmor`) no GitHub Actions que todos os workflows em `.github/workflows/*.yml` passam limpos sem violações.
