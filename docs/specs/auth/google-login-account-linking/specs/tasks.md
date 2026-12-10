---
area: auth
feature: google-login-account-linking
type: spec-tasks
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/90
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Login Google Sem Vínculo Automático Por E-mail

## Spec E Aprovação

- [x] 1. Escrever requirements, design, decisions e tasks.
- [x] 2. Aprovação do plano pelo responsável pelo produto (2026-12-10).
- [x] 3. Abrir issue de redefinição de senha (#190), fora do escopo.

## Wave 1 - Implementação E Documentação (paralelas)

- [x] 4. Erros `AccountLinkRequiredError` e `GoogleEmailNotVerifiedError` + mapeamento HTTP.
- [x] 5. Constantes de redirect de login e link; migrar `google-link.strategy.ts`.
- [x] 6. `OAuthCallbackUseCase` e DTO conforme RN-01..RN-04.
- [x] 7. `GoogleStrategy` com payload discriminado e normalização de `verified`.
- [x] 8. `googleAuthCallback` redireciona falhas sem cookies.
- [x] 9. `@AllowPendingEmailVerification()` por método.
- [x] 10. Testes unitários do use case, da strategy e do controller.
- [x] 11. Documentação de fluxo, decisão, integração, segurança e erros.

## Wave 2 - Testes De Contrato

- [x] 12. E2E do callback de login e do bloqueio de conta pendente.
- [x] 13. Integração PostgreSQL do cadastro por senha seguido do callback Google.
- [x] 14. `docs/tests/` atualizado conforme `test-suite-governance`.

## Wave 3 - Falha Na Troca Do Código OAuth (RN-08)

- [x] 17. `google_oauth_failed` nas constantes; `handleRequest` nos dois guards Google.
- [x] 18. Log `warn` com evento centralizado, sem dados sensíveis.
- [x] 19. Testes unitários dos guards e E2E dos dois callbacks com erro OAuth.
- [x] 20. Documentação de fluxo, integração e códigos de erro.

## Fechamento

- [x] 15. Checks de paridade com a CI e revisão (`danfy-review`, `security-review`).
- [x] 16. Teste real do callback contra a API local.
