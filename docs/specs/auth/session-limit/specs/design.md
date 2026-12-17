---
area: auth
feature: session-limit
type: spec-design
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/172
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/compatibility.md
---

# Design - Limite De Sessões Ativas Por Usuário

## Arquitetura E Camadas Tocadas

- **Constantes compartilhadas (`api/src/common/models/constants/auth.constants.ts`):**
  - Adicionar `sessions: { maxActivePerUser: 10 } as const` em `AUTH_CONSTANTS`.
- **Chaves Redis (`api/src/common/utils/cache-keys.factory.ts`):**
  - Manter `CacheKeys.auth.userSessions(userId)` (`auth:sessions:{userId}`, legado `SET`) durante a janela de compatibilidade `DB-COMPAT-007`.
  - Adicionar `CacheKeys.auth.userSessionsV2(userId)` (`auth:sessions:v2:{userId}`, novo `ZSET`) e prefixos auxiliares explícitos para chaves de `rt` e `rt-family` do usuário (`auth:rt:{userId}:` e `auth:rt-family:{userId}:`) passados via `ARGV` ao script Lua.
- **Scripts Lua (`api/src/modules/auth/infrastructure/cache/scripts/`):**
  - **Novo:** `create-refresh-session.script.ts` (`CREATE_REFRESH_SESSION_SCRIPT`).
  - **Atualizado:** `consume-refresh-session.script.ts` (`CONSUME_REFRESH_SESSION_SCRIPT`).
  - **Atualizado:** `revoke-refresh-session.script.ts` (`REVOKE_REFRESH_SESSION_SCRIPT`).
- **Repositório Redis (`api/src/modules/auth/infrastructure/persistence/redis-session.repository.ts`):**
  - Adaptar `createSession`, `rotateSession`, `revokeSession`, `revokeAllSessions` e `getActiveSessions` para operar sobre `auth:sessions:v2:{userId}` (`ZSET`) com dual-read/dual-cleanup de `auth:sessions:{userId}` (`SET`).
  - Nenhuma alteração em `ISessionRepository` nem nos use cases (`GenerateTokenUseCase`, `RefreshTokensUseCase`, `LogoutUseCase`, `GetActiveSessionsUseCase`, `RevokeSessionUseCase`).

## Modelo De Dados No Redis

| Chave | Tipo | Conteúdo | TTL |
| --- | --- | --- | --- |
| `auth:sessions:v2:{userId}` | `ZSET` | Membros: `jti`; Score: timestamp de `loginAt` em ms (epoch) | Renovado para `ttlSeconds` (7 dias) a cada escrita/rotação |
| `auth:sessions:{userId}` *(legado, DB-COMPAT-007)* | `SET` | Membros: `jti` criados por code N | Expira naturalmente em ≤ 7 dias; nunca muda de tipo |
| `auth:rt:{userId}:{jti}` | `STRING` | JSON `{ ...SessionMetadata, familyId }` | `ttlSeconds` (7 dias) |
| `auth:rt-family:{userId}:{familyId}` | `STRING` | `jti` vivo atual da cadeia | `ttlSeconds` (7 dias) |

## Operações Atômicas (Scripts Lua)

### 1. `CREATE_REFRESH_SESSION_SCRIPT`

- **KEYS (4):**
  1. `new_session_key` (`auth:rt:{userId}:{jti}`)
  2. `sessions_v2_key` (`auth:sessions:v2:{userId}`)
  3. `family_key` (`auth:rt-family:{userId}:{familyId}`)
  4. `legacy_sessions_key` (`auth:sessions:{userId}`)
- **ARGV (7):**
  1. `jti`
  2. `login_at_ms` (score numérico)
  3. `ttl_seconds`
  4. `session_payload` (JSON)
  5. `max_sessions` (`AUTH_CONSTANTS.sessions.maxActivePerUser`)
  6. `rt_key_prefix` (`auth:rt:{userId}:`)
  7. `family_key_prefix` (`auth:rt-family:{userId}:`)
- **Algoritmo atômico:**
  1. **Prune de órfãos no ZSET `v2`:** ler `ZRANGE sessions_v2_key 0 -1`; para cada membro cujo `EXISTS(rt_key_prefix .. member) == 0`, remover via `ZREM`.
  2. **Compatibilidade com SET legado:** se `EXISTS(legacy_sessions_key) == 1`, ler `SMEMBERS legacy_sessions_key`; remover membros órfãos via `SREM` e contar os membros legados vivos que ainda não estão no ZSET `v2`.
  3. **Gravar nova sessão:** `SET new_session_key session_payload EX ttl_seconds`, `SET family_key jti EX ttl_seconds`, `ZADD sessions_v2_key login_at_ms jti`, `EXPIRE sessions_v2_key ttl_seconds`.
  4. **Aplicar teto (`max_sessions`):**
     - Calcular `excess = (ZCARD(sessions_v2_key) + live_legacy_count) - max_sessions`.
     - Enquanto `excess > 0`:
       - Se houver membros legados vivos (criados antes do rollout, portanto mais antigos que sessões novas), remover o mais antigo/primeiro legado: ler `rt`, extrair `familyId` com `pcall(cjson.decode, raw)`, deletar `rt`, deletar `family` condicionalmente (`GET family == oldJti`) e `SREM legacy_sessions_key oldJti`.
       - Caso contrário, fazer `ZPOPMIN sessions_v2_key 1` (evita remover o `jti` recém-criado se `max_sessions >= 1`), ler `rt`, extrair `familyId` com `pcall(cjson.decode, raw)`, deletar `rt` e deletar `family` condicionalmente (`GET family == oldJti`).
       - Decrementar `excess`.
  5. Retornar quantidade de sessões descartadas (útil para auditoria/testes).

### 2. `CONSUME_REFRESH_SESSION_SCRIPT` (Rotação)

- **KEYS (5):** `previous_session_key`, `sessions_v2_key`, `family_key`, `new_session_key`, `legacy_sessions_key`.
- **ARGV (6):** `previous_jti`, `new_jti`, `ttl_seconds`, `new_session_payload`, `mode`, `fallback_score_ms`.
- Mantém semântica exata de retorno (`0 = NOT_FOUND`, `1 = CONSUMED`, `2 = REPLAYED`).
- Ao consumir:
  - Lê `existing_score = ZSCORE(sessions_v2_key, previous_jti)` (se `false`, usa `fallback_score_ms`).
  - `DEL previous_session_key`, `ZREM sessions_v2_key previous_jti`, `SREM legacy_sessions_key previous_jti`.
  - `SET new_session_key new_session_payload EX ttl_seconds`, `ZADD sessions_v2_key score new_jti`, `EXPIRE sessions_v2_key ttl_seconds`, `SET family_key new_jti EX ttl_seconds`.
- Assim, sessões legadas rotacionadas migram naturalmente para `v2` sem tocar no tipo de `auth:sessions:{userId}`.

### 3. `REVOKE_REFRESH_SESSION_SCRIPT` (Revogação unitária)

- **KEYS (4):** `session_key`, `sessions_v2_key`, `family_key`, `legacy_sessions_key`.
- **ARGV (1):** `jti`.
- Executa `DEL session_key`, `ZREM sessions_v2_key jti`, `SREM legacy_sessions_key jti`, e remove `family_key` condicionalmente se `GET family_key == jti`.

### 4. `getActiveSessions` e `revokeAllSessions`

- Leem membros de `ZRANGE sessions_v2_key 0 -1` e `SMEMBERS legacy_sessions_key` em paralelo, fazendo união deduplicada (preservando origem para limpeza de órfãos com `ZREM` ou `SREM`).
- `revokeAllSessions` remove `...rtKeys`, `...familyKeys`, `sessions_v2_key` e `legacy_sessions_key`.

## Compatibilidade N/N+1 (`DB-COMPAT-007`)

| Combinação | Compatível? | Motivo |
| --- | --- | --- |
| Code N antes do deploy | sim | baseline (`SET auth:sessions:{userId}`) |
| Code N+1 lendo sessões criadas por Code N | sim | dual-read em `auth:sessions:{userId}` + migração na rotação |
| Rollback para Code N após escrita de Code N+1 | sim | `auth:sessions:{userId}` permanece `SET` (nunca ocorre `WRONGTYPE`); `auth:rt:*` e `auth:rt-family:*` mantêm formato idêntico |

**Gate de remoção (R2):** após 7 dias (`JWT_REFRESH_EXPIRES_IN`) com Code N+1 estável em produção e Code N fora de `previous.env`, todas as chaves legadas `auth:sessions:{userId}` expiraram e o dual-read/cleanup pode ser removido.

## Estratégia De Testes

- **Unitários (`redis-session.repository.spec.ts`):** checar parâmetros passados aos scripts Lua, cálculo de score a partir de `metadata.loginAt` (com fallback seguro), dual-read e limpeza de órfãos.
- **Integração em Redis real (`api/test/session-limit-redis.integration-spec.ts` ou ampliação de `refresh-token-rotation.integration-spec.ts`):**
  1. `11` logins sequenciais → `ZCARD === 10`, 1ª sessão e família removidas (`401 INVALID_REFRESH_TOKEN`, não `POTENTIAL_SESSION_HIJACKING`).
  2. `15` logins concorrentes (`Promise.all`) → exatamente `10` sessões ativas no ZSET e `10` chaves `auth:rt:*`.
  3. Entradas órfãs no ZSET (TTL expirado em `auth:rt:*`) são limpas sem reduzir o teto real.
  4. Sessões legadas no `SET` `auth:sessions:{userId}` continuam listadas em `getActiveSessions`, migram para `v2` ao rotacionar e são contabilizadas no teto sem `WRONGTYPE`.
  5. `GET /auth/sessions` retorna no máximo `10` sessões com `isCurrent` correto.
  6. Atualizar asserções diretas em `api/test/refresh-token-rotation.integration-spec.ts` que consultavam `smembers` para consultar `zrange` em `userSessionsV2` (mantendo teste explícito de sessão legada no `SET`).

## Impacto Documental

- `docs/architecture/compatibility.md`: registrar `DB-COMPAT-007`.
- `docs/auth/flows/sessions.md`, `docs/auth/concepts/session-state.md`, `docs/auth/reference/redis-keys.md`, `docs/integrations/auth/sessions.md`, `docs/security/README.md` (§3 e §6).
- `docs/tests/integration/README.md` (se novo arquivo de integração for criado).
