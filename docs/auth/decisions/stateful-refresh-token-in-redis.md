---
area: auth
type: decision
status: current
related:
  - ../concepts/refresh-token.md
  - ../concepts/session-state.md
  - ../reference/redis-keys.md
  - ./refresh-token-replay-detection.md
---

# Refresh Token Stateful No Redis

## Decisão

Refresh tokens são JWTs, mas a sessão é validada no Redis.

## Motivos

- Permite revogação real.
- Permite listar sessões ativas.
- Permite detectar replay: um refresh token de uso único já rotacionado é reconhecido pela família do token, que só guarda o `jti` vivo (ver [Detecção de replay](./refresh-token-replay-detection.md)).

## Consequências

- Redis é dependência obrigatória do módulo auth.
- Refresh token precisa existir no Redis para ser aceito; o consumo na rotação é atômico.
- Em replay de token rotacionado, todas as sessões do usuário são revogadas e `credential_version` é incrementado.
