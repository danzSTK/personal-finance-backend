---
area: platform
type: index
status: current
last_reviewed: 2026-12-23
related:
  - ./continuous-integration.md
  - ./continuous-delivery.md
  - ./dependency-updates.md
  - ./github-actions-backend-ci.example.yml
  - ../../deploy.md
---

# Integração e Entrega Contínua (CI/CD)

Este contexto documenta os pipelines de automação do GitHub Actions, estratégias de testes automatizados na esteira, atualização de dependências e processo de deploy/rollback.

## Mapa do Contexto

- [Continuous Integration](./continuous-integration.md) — Workflow da CI (backend, relay e frontend), detecção de mudanças por categoria (`api`, `relay`, `web`), check agregado `CI`, check `PR title`, suítes de teste executadas, governança de gates e matriz de jobs.
- [Continuous Delivery](./continuous-delivery.md) — Pipeline de CD, build de containers imutáveis, publicação no GHCR e deploy na VPS (backend e relay; o frontend ainda é publicado pela Cloudflare Pages).
- [Dependency Updates](./dependency-updates.md) — Política de atualização de dependências via Dependabot (`api/`, `sefaz-relay/`, `web/`, Actions e Docker) e mitigação de vulnerabilidades.
- [Exemplo de Workflow CI](./github-actions-backend-ci.example.yml) — Arquivo de exemplo do GitHub Actions comentado para referência.

## Responsabilidade da Pasta

Consulte esta pasta quando a tarefa envolver:
- Alteração em workflows de GitHub Actions (`.github/workflows/`) e nos scripts de `.github/scripts/`.
- Checks exigidos nas rulesets de `develop` e `main` (`CI` e `PR title`).
- Políticas de gates da CI, smoke test de container ou novos jobs.
- Estratégias de release, versionamento ou deploy automático.
