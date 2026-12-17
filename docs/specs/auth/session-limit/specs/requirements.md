---
area: auth
feature: session-limit
type: spec-requirements
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/172
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../auth/flows/sessions.md
  - ../../../../auth/concepts/session-state.md
  - ../../../../auth/reference/redis-keys.md
  - ../../../../architecture/compatibility.md
  - ../../../../security/README.md
---

# Requirements - Limite De Sessões Ativas Por Usuário

## Estado De Aprovação

Aprovada pelo responsável pelo produto em 2026-12-17. Cobre a issue `#172`.

## Contexto

- Cada login (`POST /auth/sign-in`, `POST /auth/sign-up`, callback OAuth Google) cria uma sessão de refresh no Redis (`auth:rt:{userId}:{jti}` e `auth:rt-family:{userId}:{fid}`, TTL de 7 dias) e adiciona o `jti` ao conjunto `auth:sessions:{userId}` sem nenhum limite superior.
- Esse Redis compartilha memória com a blacklist de access tokens, o `ThrottlerGuard` distribuído, o estado de troca de senha e o cache de leitura, rodando em produção com `maxmemory` finito e política `noeviction`.
- Sem teto por conta, um único usuário pode acumular sessões ilimitadas, pressionar a memória do Redis até recusar escritas de segurança e degradar `GET /auth/sessions`.

## Escopo

- Impor um teto centralizado e atômico de sessões ativas por usuário (padrão: `10` sessões) em `AUTH_CONSTANTS`.
- Substituir o índice de sessões ativas por um `ZSET` ordenado por `loginAt` em chave versionada (`auth:sessions:v2:{userId}`), descartando atomicamente as sessões mais antigas (chave de refresh token e família associada) quando o teto for excedido.
- Preservar compatibilidade N/N+1 com sessões legadas gravadas no `SET` `auth:sessions:{userId}` durante deploy e rollback (`DB-COMPAT-007`).
- Atualizar documentação de autenticação, Redis, segurança e compatibilidade, e cobrir com testes de integração em Redis real.

## Fora De Escopo

- Rate limit por conta adicional ao rate limit por IP (item separado).
- Alerta de uso de memória do Redis (item separado).
- Alteração do contrato HTTP de `GET /auth/sessions` ou `DELETE /auth/sessions/:jti`.

## Requisitos

- **R1.** `WHEN` um usuário autentica com sucesso (`POST /auth/sign-in`, `POST /auth/sign-up` ou `GET /auth/google/callback`), `THE SYSTEM SHALL` criar a nova sessão e garantir atomicamente que a quantidade de sessões ativas desse usuário não exceda `AUTH_CONSTANTS.sessions.maxActivePerUser` (`10`).
- **R2.** `WHEN` a criação de uma nova sessão fizer o usuário ultrapassar o teto, `THE SYSTEM SHALL` revogar atomicamente a(s) sessão(ões) mais antiga(s) — removendo o `jti` do índice, removendo `auth:rt:{userId}:{oldJti}` e removendo `auth:rt-family:{userId}:{oldFid}` quando a família ainda apontar para `oldJti`.
- **R3.** `WHEN` um refresh token pertencente a uma sessão descartada pelo teto for apresentado em `POST /auth/refresh`, `THE SYSTEM SHALL` rejeitá-lo com `401 INVALID_REFRESH_TOKEN` (não `POTENTIAL_SESSION_HIJACKING`, pois a família da sessão descartada também foi removida).
- **R4.** `WHEN` ocorrerem múltiplos logins concorrentes para o mesmo usuário, `THE SYSTEM SHALL` manter a invariante de que o número de sessões ativas nunca excede `AUTH_CONSTANTS.sessions.maxActivePerUser`.
- **R5.** `WHEN` existirem entradas órfãs/expiradas no índice de sessões (cujo `auth:rt:{userId}:{jti}` já expirou no Redis), `THE SYSTEM SHALL` limpar essas entradas antes de aplicar o teto para que sessões expiradas não reduzam a cota efetiva do usuário.
- **R6.** `WHEN` um refresh token for rotacionado (`POST /auth/refresh`), `THE SYSTEM SHALL` substituir `previousJti` por `newJti` dentro da mesma família preservando o score original da sessão (sem incrementar a contagem nem descartar outra sessão).
- **R7.** `WHEN` `GET /auth/sessions` for chamado, `THE SYSTEM SHALL` retornar no máximo `AUTH_CONSTANTS.sessions.maxActivePerUser` sessões válidas, mantendo a marcação `isCurrent` correta, incluindo sessões legadas ainda vivas durante a janela de rollout.
- **R8.** `WHEN` `DELETE /auth/sessions/:jti`, `POST /auth/logout` ou `revokeAllSessions` forem executados, `THE SYSTEM SHALL` remover a(s) sessão(ões) tanto do novo índice `ZSET` quanto do índice legado `SET`, sem erro caso qualquer um dos dois não exista.
- **R9.** `WHEN` houver deploy para code N+1 ou rollback para code N, `THE SYSTEM SHALL` nunca alterar o tipo Redis da chave legada `auth:sessions:{userId}` (evitando `WRONGTYPE` em code N) e registrar o shim `DB-COMPAT-007` em `docs/architecture/compatibility.md`.

## Casos Limite

- **Empate de timestamp (`loginAt` igual em ms):** dois logins no mesmo milissegundo ainda resultam em cardinalidade exata `<= maxActivePerUser` (desempate determinístico por ordem lexicográfica do `jti` no ZSET).
- **Sessão legada sem `familyId`:** descarte ou revogação de sessão sem `familyId` não falha ao tentar decodificar ou remover chave de família.
- **Payload JSON corrompido em `auth:rt:*`:** tratado de forma segura (`pcall(cjson.decode, ...)`) sem abortar o script Lua.
- **Teto definido em local único:** nenhuma constante mágica duplicada fora de `AUTH_CONSTANTS.sessions.maxActivePerUser`.

## Critérios De Aceite

- `N + 1` logins sequenciais do mesmo usuário mantêm `ZCARD = 10` e invalidam o refresh token da 1ª sessão (`401 INVALID_REFRESH_TOKEN`).
- `15` logins concorrentes do mesmo usuário encerram com exatamente `10` sessões ativas no índice e `10` chaves `auth:rt:*` vivas.
- `GET /auth/sessions` retorna no máximo `10` sessões com `isCurrent` consistente.
- Rotação de refresh token e logout continuam passando integralmente (incluindo sessões legadas criadas no `SET` `auth:sessions:{userId}`).
- Documentação em `docs/auth/`, `docs/security/README.md` e `docs/architecture/compatibility.md` atualizada.
