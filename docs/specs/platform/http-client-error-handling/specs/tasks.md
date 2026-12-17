---
area: platform
feature: http-client-error-handling
type: spec-tasks
status: current
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Erros De Cliente Antes Do Roteamento Sem 500 Nem Alerta

- [x] 1. Spec aprovada (2026-12-10).
- [x] 2. Constante `UNMATCHED_ROUTE` e fallback em `normalizeRoute`.
- [x] 3. Ramo de erro de cliente `http-errors` no `AppExceptionFilter`.
- [x] 4. Testes unitários do filtro.
- [x] 5. E2E com o parser real em `observability.e2e-spec.ts`.
- [x] 6. Documentação de erros, observabilidade e segurança.
- [x] 7. Checks de paridade com a CI e teste ao vivo com `curl`.
