---
area: platform
feature: swagger-toggle
type: spec-decisions
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/189
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions - Montagem Condicional Do Swagger (`/docs` E `/docs-json`)

## DEC-001 - Desabilitar Swagger Por Padrão Em Produção E Teste (`SWAGGER_ENABLED` Opcional)

Status: accepted

Decision:
Introduzir `SWAGGER_ENABLED` opcional com resolução fail-closed: `false` por padrão em `production` e `test`, `true` por padrão em `development`, podendo ser sobrescrita explicitamente em qualquer ambiente.

Reason:
Elimina exposição pública de inventário de rotas/DTOs em produção sem quebrar o fluxo local documentado em `docs/getting-started.md` nem exigir nova variável obrigatória em ambientes existentes ou no worker.

Impact:
Produção responde `404` em `/docs`, `/docs-json` e `/docs-yaml` sem nenhuma alteração manual no `.env` de produção; desenvolvimento local mantém `/docs` acessível.
