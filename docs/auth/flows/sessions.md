---
area: auth
type: flow
status: current
related:
  - ../concepts/session-state.md
  - ../reference/redis-keys.md
  - ../../integrations/auth/sessions.md
---

# Sessões Ativas

Permite listar e revogar sessões do usuário autenticado.

## Limite de sessões ativas

Cada usuário pode manter no máximo `10` sessões simultâneas (`AUTH_CONSTANTS.sessions.maxActivePerUser`), indexadas por `loginAt` em `auth:sessions:v2:{userId}` (`ZSET`).

- Quando um novo login (`POST /auth/sign-in`, `POST /auth/sign-up` ou `GET /auth/google/callback`) ultrapassa esse teto, a criação da sessão limpa antes entradas expiradas/órfãs e revoga atomicamente a(s) sessão(ões) mais antiga(s) (removendo `auth:rt:{userId}:{oldJti}` e `auth:rt-family:{userId}:{oldFid}` quando a família ainda aponta para `oldJti`).
- Reapresentar em `POST /auth/refresh` um refresh token descartado pelo teto responde `401 INVALID_REFRESH_TOKEN` (sem disparar detecção de replay/hijacking nas demais sessões válidas).
- A rotação em `POST /auth/refresh` substitui o `jti` na mesma família preservando o score original de `loginAt`, sem incrementar a contagem nem descartar outra sessão.

## GET /auth/sessions

Retorna no máximo `10` sessões ativas válidas com metadata:

- `jti`;
- `isCurrent`;
- browser;
- sistema operacional;
- dispositivo;
- IP;
- localização;
- `loginAt`.

## DELETE /auth/sessions/:jti

Revoga uma sessão específica (removendo-a do índice `v2` e do índice legado durante a janela `DB-COMPAT-007`).

Se o `jti` não existir para o usuário, retorna `404 Not Found`.
