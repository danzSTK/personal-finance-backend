---
area: auth
feature: cross-tab-session-refresh
type: spec-tasks
status: current
last_reviewed: 2026-12-10
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tarefas — refresh de sessão coordenado entre abas

- [x] 1. Adicionar `AUTH_TAB_SYNC` e `AUTH_TAB_MESSAGE_TYPES` em `src/features/auth/constants/auth.constants.ts`
- [x] 2. Criar `src/features/auth/utils/authTabSync.ts` (`AuthTabChannel`, `parseAuthTabMessage`, `createAuthTabChannel`, `authTabChannel`)
- [x] 3. Migrar `auth.store.ts` de `localStorage` `auth_logout` para `BroadcastChannel` (`logout()` publica `session-ended`; mensagem recebida executa `useAuthStore.persist.clearStorage()` e redireciona para `/sign-in`; originalmente `clearAuth()`, substituído em `auth-error-contract-v2` `DEC-009`)
- [x] 4. Implementar `src/features/auth/api/sessionRefreshCoordinator.ts` (`createSessionRefreshCoordinator`, geração, Web Locks, `AbortController` por `session-ended`, caminho sem `locks`)
- [x] 5. Reescrever o interceptor de `auth.api.ts`: carimbo `_authGeneration`, single-flight por promessa compartilhada, `_retry = true` em toda reexecução, logout apenas em `401` do refresh, remoção de `isRefreshing`/`failedQueue`/`processQueue` e do ramo morto de URL `/auth/refresh`
- [x] 6. Testes do coordenador com `navigator.locks` e `BroadcastChannel` simulados
- [x] 7. Testes do interceptor de `auth.api.ts` (um refresh para `401` concorrentes, falha `401` terminal, falha não `401` sem logout/broadcast, `_retry` em seguidores)
- [x] 8. Testes do store (`logout()` publica `session-ended`; `session-ended` recebido limpa estado sem republicar)
- [x] 9. Atualizar documentação viva (`docs/auth/`, `DEC-AUTH-014`, `DEC-AUTH-007`, `src/features/auth/AGENTS.md`) e esta spec
- [x] 10. Executar `npm run lint`, `npm test` e `npm run build`
- [x] 11. Corrigir o laço de recargas entre abas em `auth.store.ts`: `logout()` só publica `session-ended` se a aba estava autenticada, e o receptor ignora a mensagem em aba não autenticada (`DEC-009`), com testes
- [x] 12. Validar em Chromium real com 3 abas e backend #171 (ver "Validação em navegador real" em [requirements.md](./requirements.md))

## Notas de rollout

- O frontend deve ser publicado antes ou junto da issue backend #171; a ordem de deploy é decisão do responsável pelo release.
- Abas ainda com o bundle anterior (sem lock) e respostas de refresh perdidas são riscos residuais aceitos (`DEC-002` em [decisions.md](./decisions.md)).
- Em desenvolvimento, editar código da API de auth dispara recargas completas (Vite full reload) de todas as abas; se ocorrerem com um refresh em voo, o navegador pode ficar com o token antigo e o backend revogar todas as sessões (mesmo risco de `DEC-002`). Não é defeito do coordenador.
