---
area: shared
feature: service-unavailable-handling
type: spec-tasks
status: current
last_reviewed: 2026-12-17
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tarefas — tratamento de `503 DATABASE_UNAVAILABLE` e indisponibilidade temporária da plataforma

## Wave 1 — Infraestrutura `shared` (erros, política de retry e tela dedicada)

- [x] 1. Registrar `DATABASE_UNAVAILABLE` e `SERVICE_UNAVAILABLE` em `src/shared/errors/apiErrorCodes.ts` e adicionar `isPlatformServiceUnavailableError` em `src/shared/errors/parseApiError.ts`
- [x] 2. Mapear `DATABASE_UNAVAILABLE`, `SERVICE_UNAVAILABLE` e fallback `503` em `src/shared/errors/resolveApiError.ts` sem alterar `500 INTERNAL_SERVER_ERROR` nem códigos `503` de subsistemas
- [x] 3. Criar `src/shared/errors/queryRetry.ts` (`shouldRetryApiQuery`, `getApiQueryRetryDelay`) respeitando `Retry-After` e teto de 1 retentativa em `503`, exportando em `src/shared/errors/index.ts`
- [x] 4. Cobrir catálogo, resolução, classificação e política de retry com testes unitários em `src/shared/errors/resolveApiError.test.ts` e `src/shared/errors/queryRetry.test.ts`
- [x] 5. Criar `src/shared/components/organisms/ServiceUnavailableScreen.tsx` (página dedicada Danfy Dark sem detalhes técnicos, com suporte a `Retry-After` e acessibilidade) e seus testes em `ServiceUnavailableScreen.test.tsx`

## Wave 2 — Integração `app`, queries de features e documentação viva

- [x] 6. Atualizar `src/app/providers/QueryProvider.tsx` (`createAppQueryClient`, `shouldRetryApiQuery`, `getApiQueryRetryDelay`, `mutations.retry: false`) e adicionar testes em `QueryProvider.test.tsx`
- [x] 7. Atualizar boot de sessão e `handleEmailVerificationRequired` em `src/app/routes/index.tsx` para renderizar `ServiceUnavailableScreen` *in-place* em `503` sem limpar sessão nem perder a URL, com testes em `src/app/routes/index.test.tsx`
- [x] 8. Atualizar `src/features/auth/components/templates/AuthCallbackPage.tsx` para renderizar `ServiceUnavailableScreen` com retry em `503` de `/users/me`, atualizar `AuthCallbackPage.test.tsx` e adicionar teste explícito de `503 DATABASE_UNAVAILABLE` no refresh em `src/features/auth/api/auth.api.test.ts`
- [x] 9. Alinhar overrides de `retry` nas queries de `accounts`, `auth`, `budgets`, `categories`, `fiscal-notes` e `transactions` para usar `shouldRetryApiQuery` e adicionar regressão de formulário preservado em `503` em `BudgetFormSheet.test.tsx`
- [x] 10. Atualizar documentação viva (`docs/architecture/api-error-handling.md`, `docs/README.md`, `src/shared/AGENTS.md`, `docs/auth/{flows/session-lifecycle,flows/oauth-google,concepts/session-and-cookie-model,reference/api-and-routes}.md` e `src/features/auth/AGENTS.md`)

## Verificação final

- [x] 11. Revisar diffs completos, executar `npm run lint`, suíte de testes (`vitest`) e `npm run build`
- [x] 12. Validar comportamento real em navegador/ambiente local (incluindo redesign full-canvas sem card conforme `DEC-005`) e finalizar entrega (commits/PRs e fechamento das issues danzSTK/personal-finance-frontend#18, danzSTK/personal-finance-frontend#19 e danzSTK/personal-finance-frontend#20)
