---
area: auth
type: concept
status: current
related:
  - ./session-state.md
  - ../flows/refresh-token-rotation.md
  - ../decisions/stateful-refresh-token-in-redis.md
  - ../decisions/refresh-token-replay-detection.md
---

# Refresh Token

O refresh token é um JWT de vida mais longa usado para renovar a sessão.

Características:

- Assinado com secret diferente do access token.
- Enviado em cookie HttpOnly `refreshToken`.
- Persistido no Redis como sessão stateful.
- Identificado por `jti` e por `fid`, a família do token: um `fid` por login, preservado em todas as rotações da cadeia.
- De uso único: cada rotação consome a sessão do token apresentado e emite um novo refresh token.

A existência do refresh token no Redis define se a sessão ainda está ativa.

A chave `auth:rt-family:{userId}:{fid}` guarda o `jti` do único token vivo da cadeia. Se um refresh token válido criptograficamente for apresentado com `jti` diferente do atual da família (ou seja, já foi rotacionado, mesmo que várias rotações atrás), o sistema trata como replay/hijacking: revoga todas as sessões do usuário, incrementa `users.credential_version` e responde `401`. Se a família não existe (logout, revogação manual, expiração), a resposta é apenas `401`, sem revogar outras sessões. A memória cresce com o número de sessões ativas, não com o número de rotações. Tokens emitidos antes das famílias (sem `fid`) rotacionam pela sessão, sem detecção de replay, e o novo token já nasce com família.
