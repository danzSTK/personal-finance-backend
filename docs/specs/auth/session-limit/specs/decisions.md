---
area: auth
feature: session-limit
type: spec-decisions
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/172
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions - Limite De Sessões Ativas Por Usuário

## DEC-001 - Usar Chave Versionada `auth:sessions:v2:{userId}` Em Vez De Converter `auth:sessions:{userId}` In-Place

Status: accepted

Decision:
Armazenar o índice `ZSET` em uma nova chave `auth:sessions:v2:{userId}`, mantendo `auth:sessions:{userId}` intacta como `SET` (somente leitura/limpeza durante a janela `DB-COMPAT-007`).

Reason:
Converter a chave existente `auth:sessions:{userId}` de `SET` para `ZSET` quebraria qualquer rollback para code N com `WRONGTYPE Operation against a key holding the wrong kind of value` em `SADD`/`SMEMBERS`/`SREM`. Chave versionada segue o mesmo precedente já adotado em `users:v2:id:*` e `accounts:v2:*`.

Impact:
Zero risco de `WRONGTYPE` em deploy ou rollback; exige um shim temporário de 7 dias (`DB-COMPAT-007`) até expiração natural das chaves legadas.

## DEC-002 - Teto Padrão De 10 Sessões Ativas Por Usuário (FIFO Por `loginAt`)

Status: accepted

Decision:
Fixar `AUTH_CONSTANTS.sessions.maxActivePerUser = 10` e ordenar o `ZSET` pelo timestamp de `loginAt` (preservado nas rotações de refresh token).

Reason:
10 sessões simultâneas atendem confortavelmente usuários multi-dispositivo (celular, tablet, desktop, navegadores) enquanto limitam o consumo de memória no Redis (~5,5 KB/usuário) e reduzem a janela de exposição de sessões antigas esquecidas. Preservar `loginAt` na rotação mantém semântica previsível de descartar a sessão mais antiga criada.

Impact:
A 11ª autenticação simultânea da mesma conta revoga automaticamente a sessão mais antiga e sua família de refresh token.

## DEC-003 - Remover Também `auth:rt-family:{userId}:{oldFid}` Ao Descartar Sessão Pelo Teto

Status: accepted

Decision:
O script Lua de criação lê o `familyId` dentro de `auth:rt:{userId}:{oldJti}` via `pcall(cjson.decode, ...)` e remove `auth:rt-family:{userId}:{oldFid}` quando ela ainda apontar para `oldJti`.

Reason:
Sem remover a família, a chave órfã ocuparia memória no Redis por até 7 dias. Removendo a família atomicamente, o comportamento ao reapresentar o token descartado fica idêntico ao de revogação manual (`401 INVALID_REFRESH_TOKEN`), sem disparar falso positivo de `POTENTIAL_SESSION_HIJACKING`.

Impact:
Memória do Redis permanece estritamente proporcional às sessões ativas e o cliente recebe um `401` limpo sem revogar as demais sessões válidas do usuário.
