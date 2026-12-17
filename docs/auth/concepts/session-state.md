---
area: auth
type: concept
status: current
related:
  - ./refresh-token.md
  - ../reference/redis-keys.md
  - ../flows/sessions.md
  - ../flows/refresh-token-rotation.md
---

# Sessão Stateful

Sessões são stateful no Redis.

Cada sessão é identificada pelo `jti` do refresh token. O Redis guarda:

- metadata da sessão (`auth:rt:{userId}:{jti}`);
- índice ordenado de sessões ativas do usuário (`auth:sessions:v2:{userId}`, `ZSET` ordenado por `loginAt` em ms, limitado a `AUTH_CONSTANTS.sessions.maxActivePerUser = 10`, com leitura/limpeza compatível do `SET` legado `auth:sessions:{userId}` durante a janela `DB-COMPAT-007`);
- a família de cada sessão (`auth:rt-family:{userId}:{fid}`), que aponta para o `jti` vivo da cadeia e permite distinguir replay de token expirado ou revogado;
- blacklist de access tokens encerrados antes do vencimento.

Metadata de sessão inclui informações como:

- browser;
- sistema operacional;
- dispositivo;
- IP;
- localização;
- data de login.

Esse desenho permite listar sessões, impor limite atômico de sessões simultâneas por conta (descartando em ordem FIFO as sessões mais antigas junto com suas famílias), revogar uma sessão específica e invalidar todas as sessões quando houver replay de refresh token (ver [Refresh Token Rotation](../flows/refresh-token-rotation.md)).

A criação de sessão e a rotação são atômicas via scripts Lua:

- na criação (`CREATE_REFRESH_SESSION_SCRIPT`), entradas órfãs são podadas, a nova sessão e sua família são gravadas no `ZSET` `auth:sessions:v2:{userId}` e qualquer excedente acima de `10` sessões ativas (considerando também sessões legadas vivas em `auth:sessions:{userId}`) tem `auth:rt:*` e `auth:rt-family:*` removidos atomicamente;
- na rotação (`CONSUME_REFRESH_SESSION_SCRIPT`), verificação da família, remoção da sessão antiga nos índices `v2` e legado, criação da nova sessão preservando o score original de `loginAt` e atualização da família acontecem em um único script Lua;
- logout, revogação por `jti` e revogação total removem a sessão e a família correspondente de ambos os índices (`auth:sessions:v2:{userId}` e `auth:sessions:{userId}`).
