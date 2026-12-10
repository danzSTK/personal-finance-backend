---
area: auth
type: flow
status: current
endpoint: POST /auth/refresh
related:
  - ../concepts/refresh-token.md
  - ../concepts/session-state.md
  - ../decisions/stateful-refresh-token-in-redis.md
  - ../decisions/refresh-token-replay-detection.md
  - ../reference/redis-keys.md
  - ../../integrations/auth/refresh-tokens.md
---

# Refresh Token Rotation

Renova a sessão usando o cookie `refreshToken`. Cada refresh token vale para **uma única** rotação.

## Fluxo

1. `JwtRefreshGuard` (`JwtRefreshStrategy`) valida assinatura, expiração, presença do `jti` e a `credentialVersion` do token contra `users.credential_version`, e extrai o `fid` (família). Falha aqui responde `401` simples. A strategy **não** consulta o Redis de sessões.
2. `RefreshTokensUseCase` carrega o usuário e pede a rotação ao `GenerateTokenUseCase`, que gera o novo `jti` e executa **uma única operação atômica** no Redis (script Lua, ver [Chaves Redis](../reference/redis-keys.md)) sobre a família `auth:rt-family:{userId}:{fid}`. O script devolve um de três resultados:
   - `CONSUMED`: a família apontava para o `jti` apresentado; a sessão antiga (`auth:rt:*` e entrada em `auth:sessions:{userId}`) foi removida, a nova sessão foi criada e a família passou a apontar para o novo `jti` (TTL renovado).
   - `REPLAYED`: a família existe, mas aponta para outro `jti` (o token apresentado já foi rotacionado, inclusive várias rotações atrás). Nada é escrito.
   - `NOT_FOUND`: a família não existe (logout, revogação manual, expiração).
   - Token legado sem `fid`: a sessão `auth:rt:{userId}:{jti}` decide (existe → `CONSUMED`, com família nova para o novo token; não existe → `NOT_FOUND`); não há detecção de replay.
3. Em `CONSUMED`: assina o novo access token e o novo refresh token (mesmo `fid`) e atualiza os cookies HttpOnly. Tokens só são devolvidos depois da rotação aceita.

## Proteção Contra Replay

Reapresentar um refresh token **já rotacionado** (`REPLAYED`) é tratado como possível sequestro:

1. todas as sessões e famílias do usuário são revogadas (`auth:sessions:{userId}`, as chaves `auth:rt:*` e `auth:rt-family:*` removidas);
2. `users.credential_version` é incrementado (mesmo mecanismo da troca de senha), o que invalida access tokens vivos e qualquer refresh token da cadeia, inclusive o mais recente;
3. a resposta é `401` com código `POTENTIAL_SESSION_HIJACKING`;
4. um log estruturado `REFRESH_TOKEN_REPLAY_DETECTED` (apenas `userId` e `familyId`) é emitido.

Não existe janela de tolerância. Duas requisições concorrentes com o mesmo refresh token resultam em exatamente uma rotação bem-sucedida; a outra é replay e revoga tudo, inclusive a sessão recém-criada pela primeira. Clientes devem serializar chamadas de refresh (por exemplo, entre abas).

Um replay não cria sessão: a rotação só escreve quando devolve `CONSUMED`. Se a sessão criada pela requisição vencedora for gravada depois da revogação em massa, ela permanece no Redis como entrada inerte até o TTL: o `credential_version` já incrementado impede que seus tokens sejam aceitos e um novo sign-in cria uma sessão válida independente.

## O que NÃO é replay

Tokens cuja família não existe respondem `401` simples (`INVALID_REFRESH_TOKEN`), sem revogar outras sessões:

- refresh token de uma sessão encerrada por [logout](./logout.md) ou revogada em [Sessões ativas](./sessions.md);
- refresh token cuja sessão e família Redis expiraram;
- refresh token legado (sem `fid`) cuja sessão já foi rotacionada ou removida;
- usuário inexistente.

## Respostas

| Situação                                              | Status | Código                        | Revoga outras sessões |
| ----------------------------------------------------- | -----: | ----------------------------- | :-------------------: |
| Rotação normal                                        |  `201` | —                             |          não          |
| Token inválido/expirado, jti ausente, versão antiga   |  `401` | `UNAUTHORIZED`                |          não          |
| Família ausente (logout, revogada, expirada)          |  `401` | `INVALID_REFRESH_TOKEN`       |          não          |
| Token já rotacionado reapresentado                    |  `401` | `POTENTIAL_SESSION_HIJACKING` |          sim          |
