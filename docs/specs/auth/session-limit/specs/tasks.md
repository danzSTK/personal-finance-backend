---
area: auth
feature: session-limit
type: spec-tasks
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/172
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Limite De Sessões Ativas Por Usuário

- [ ] 1. Adicionar `AUTH_CONSTANTS.sessions.maxActivePerUser = 10` em `api/src/common/models/constants/auth.constants.ts` e `CacheKeys.auth.userSessionsV2(userId)` + prefixos auxiliares em `api/src/common/utils/cache-keys.factory.ts`.
- [ ] 2. Criar `api/src/modules/auth/infrastructure/cache/scripts/create-refresh-session.script.ts` (criação atômica no ZSET, prune de órfãos, contagem de legados e descarte das mais antigas com limpeza de `rt` e `rt-family`).
- [ ] 3. Atualizar `consume-refresh-session.script.ts` e `revoke-refresh-session.script.ts` para operar sobre `auth:sessions:v2:{userId}` (`ZSET`) e limpar `auth:sessions:{userId}` (`SET`) em paralelo.
- [ ] 4. Atualizar `RedisSessionRepository` (`createSession`, `rotateSession`, `revokeSession`, `revokeAllSessions`, `getActiveSessions`) para usar o novo ZSET com dual-read/dual-cleanup compatível.
- [ ] 5. Atualizar testes unitários (`redis-session.repository.spec.ts`) e testes de integração em Redis real (`refresh-token-rotation.integration-spec.ts` + cobertura de teto, concorrência, órfãos e sessões legadas).
- [ ] 6. Atualizar `docs/architecture/compatibility.md` (`DB-COMPAT-007`), `docs/auth/flows/sessions.md`, `docs/auth/concepts/session-state.md`, `docs/auth/reference/redis-keys.md`, `docs/integrations/auth/sessions.md` e `docs/security/README.md`.
