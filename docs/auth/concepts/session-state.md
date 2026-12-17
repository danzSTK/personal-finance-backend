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

- metadata da sessão;
- conjunto de sessões ativas do usuário;
- a família de cada sessão (`auth:rt-family:{userId}:{fid}`), que aponta para o `jti` vivo da cadeia e permite distinguir replay de token expirado ou revogado;
- blacklist de access tokens encerrados antes do vencimento.

Metadata de sessão inclui informações como:

- browser;
- sistema operacional;
- dispositivo;
- IP;
- localização;
- data de login.

Esse desenho permite listar sessões, revogar uma sessão específica e invalidar todas as sessões quando houver replay de refresh token (ver [Refresh Token Rotation](../flows/refresh-token-rotation.md)).

A rotação é atômica: verificação da família, remoção da sessão antiga e do `jti` no conjunto `auth:sessions:{userId}`, criação da nova sessão e atualização da família acontecem em um único script Lua. Logout, revogação por `jti` e revogação total removem a sessão e a família correspondente.
