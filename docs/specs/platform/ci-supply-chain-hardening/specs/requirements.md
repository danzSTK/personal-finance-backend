---
area: platform
feature: ci-supply-chain-hardening
type: spec-requirements
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/177
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../platform/ci-cd/continuous-delivery.md
  - ../../../../platform/ci-cd/continuous-integration.md
  - ../../../../platform/ci-cd/dependency-updates.md
  - ../../../../security/README.md
---

# Requirements - Hardening De Supply Chain Da CI/CD E Vercel CLI

## Estado De Aprovação

Aprovada pelo responsável pelo produto em 2026-12-17. Cobre a issue `#177`.

## Contexto

- Em `.github/workflows/backend-cd.yml` (`deploy-sefaz-relay`), o deploy do `sefaz-relay` executa `npm install --global vercel@68.0.0` sem lockfile e no mesmo step em que `VERCEL_TOKEN`, `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID` estão expostos no ambiente.
- Em `.github/workflows/backend-ci.yml`, todas as 9 ocorrências de `uses:` apontam para tags móveis (`actions/checkout@v7`, `actions/setup-node@v6`) e nenhum dos 5 checkouts define `persist-credentials: false`.
- `.github/dependabot.yml` cobre `npm` apenas em `/api`, deixando `/sefaz-relay` fora das atualizações automáticas.
- A CI não executa análise estática de segurança/qualidade de workflows para impedir regressões.

## Escopo

- Adicionar `vercel` às `devDependencies` de `sefaz-relay/package.json` (com resolução e integridade fixadas em `sefaz-relay/package-lock.json`) e substituir `npm install --global vercel@...` em `backend-cd.yml` por execução local via `npx --no-install vercel` (instalado em step prévio `npm ci` sem segredos no ambiente).
- Fixar todas as actions de `.github/workflows/backend-ci.yml` por SHA completo de 40 caracteres com comentário da versão, e definir `persist-credentials: false` em todos os `actions/checkout`.
- Adicionar job de análise estática de workflows (`zizmor` / `actionlint`) em `backend-ci.yml` que falha em regressões (ex.: action por tag ou `persist-credentials` omitido).
- Adicionar monitoramento `npm` para `/sefaz-relay` em `.github/dependabot.yml`.
- Atualizar a documentação operacional em `docs/platform/ci-cd/` e `docs/fiscal-notes/reference/sefaz-relay-contract-and-operations.md`.

## Fora De Escopo

- Migração do `sefaz-relay` da Vercel para AWS Lambda (coberta pela issue `#148`).
- Alteração de segredos ou permissões de deploy de produção.

## Requisitos

- **R1.** `THE SYSTEM SHALL` remover qualquer `npm install --global` de `.github/workflows/*.yml`; nenhum step com `VERCEL_TOKEN` no ambiente poderá instalar pacotes sem lockfile.
- **R2.** `WHEN` o job `deploy-sefaz-relay` de `backend-cd.yml` executar, `THE SYSTEM SHALL` instalar dependências de `sefaz-relay/` via `npm ci` em um step sem segredos de deploy e executar `npx --no-install vercel` nos steps de `pull`, `build` e `deploy`.
- **R3.** `THE SYSTEM SHALL` fixar 100% das referências `uses:` em `.github/workflows/*.yml` por SHA completo de commit (com comentário da versão) e definir `persist-credentials: false` em todos os `actions/checkout`.
- **R4.** `WHEN` uma PR ou push alterar `.github/workflows/*.yml`, `THE SYSTEM SHALL` executar análise estática de workflows na CI (`zizmor`) e falhar o job caso exista violação de hardening (como action sem SHA ou `persist-credentials` ausente).
- **R5.** `THE SYSTEM SHALL` incluir o diretório `/sefaz-relay` (ecossistema `npm`) em `.github/dependabot.yml` para manter a Vercel CLI e demais devDependencies atualizadas via PR.
- **R6.** `THE SYSTEM SHALL` preservar integralmente o funcionamento do job `sefaz-relay-quality` (`format:check`, `lint:check`, `typecheck`, `build`, `test`) e dos demais jobs da CI.

## Casos Limite

- Instalação de `vercel` em `sefaz-relay/` não deve interferir no bundle de runtime do relay nem quebrar `sefaz-relay` `npm run typecheck` / `npm run build` / `npm test`.
- A ferramenta de análise estática de workflows adicionada em `backend-ci.yml` também precisa estar fixada por SHA (sem introduzir nova tag móvel!).
- Garantir que nenhum step dos workflows atuais dependa de `persist-credentials: true` (nenhum job do `backend-ci.yml` faz `git push`).

## Critérios De Aceite

- `grep -n "npm install --global" .github/workflows/*.yml` retorna vazio.
- Todas as actions de `.github/workflows/*.yml` usam SHA de 40 caracteres e todos os checkouts definem `persist-credentials: false`.
- Job de análise estática de workflows passa verde na CI para todos os workflows do repositório (e falha se uma tag móvel for introduzida em teste).
- `sefaz-relay` passa `npm ci`, `format:check`, `lint:check`, `typecheck`, `build`, `test` e `npx --no-install vercel --version`.
- `.github/dependabot.yml` e docs em `docs/platform/ci-cd/` atualizados.
