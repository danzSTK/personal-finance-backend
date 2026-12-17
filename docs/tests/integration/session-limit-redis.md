# `session-limit-redis.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/session-limit-redis.integration-spec.ts`
- Categoria: integração.
- Objetivo: validar contra Redis real o limite atômico de sessões ativas por usuário
  (`AUTH_CONSTANTS.sessions.maxActivePerUser = 10`), o índice `ZSET` versionado
  `auth:sessions:v2:{userId}`, a poda de órfãos, a preservação de score em rotação e a
  compatibilidade N/N+1 (`DB-COMPAT-007`) com o `SET` legado `auth:sessions:{userId}`.
- Fora de escopo: PostgreSQL, NestJS, guards HTTP e emissão de JWT (o fluxo completo de
  rotação com PostgreSQL está em [refresh-token-rotation](./refresh-token-rotation.md)).

## Comportamentos comprovados

- `11` logins sequenciais mantêm `ZCARD = 10`, removem a sessão mais antiga junto com sua
  chave `auth:rt-family:*` e fazem o reuso do token descartado resultar em `NOT_FOUND`
  (plain `401`, sem falso positivo de replay/hijacking);
- `15` logins concorrentes (`Promise.all`) terminam atomicamente com exatamente `10`
  sessões no `ZSET`, `10` chaves `auth:rt:*` e `10` chaves `auth:rt-family:*`;
- empates de timestamp (`loginAt` igual em ms) nunca descartam a sessão recém-criada;
- entradas órfãs no `ZSET` (cujo `auth:rt:*` expirou) são podadas antes do teto sem
  reduzir a cota real de sessões vivas;
- a rotação de refresh token preserva o score original de `loginAt` no `ZSET` sem
  incrementar a contagem nem descartar outra sessão;
- sessões legadas no `SET` `auth:sessions:{userId}` (com ou sem `familyId`) continuam
  listadas em `getActiveSessions`, migram para `v2` ao rotacionar, entram na conta do teto
  (sendo descartadas primeiro) e são limpas em `revokeSession`/`revokeAllSessions` sem
  nunca alterar o tipo Redis da chave legada (`WRONGTYPE` impossível);
- payload JSON corrompido em `auth:rt:*` não aborta o descarte atômico no script Lua.

## Composição

- Componentes reais: `redis:7-alpine`, ioredis, `RedisService`, scripts Lua de sessão e
  `RedisSessionRepository`.
- Componentes mockados: nenhum.

## Dependências de execução

| Dependência | Versão                           | Provisionamento               | Obrigatória |
| ----------- | -------------------------------- | ----------------------------- | ----------- |
| Redis       | `7-alpine`                       | Testcontainers, porta efêmera | sim         |
| Docker      | versão disponível no host/runner | daemon local ou CI            | sim         |

Não usa rede externa além do download inicial da imagem, credenciais reais ou
portas fixas. Dependência já existente no job de integração; nenhuma mudança de
pipeline foi necessária.

## Isolamento e cleanup

Cada cenário usa UUIDs sintéticos e `FLUSHDB`. Cliente e container são fechados em
`afterAll`.

## Execução

```bash
npm run test:integration -- --runTestsByPath test/session-limit-redis.integration-spec.ts
npm run test:integration
```

- Job de CI: `Integration tests`.
- Falhas de ambiente: Docker indisponível ou download da imagem bloqueado.

## Quando atualizar

Atualizar quando mudarem o limite `AUTH_CONSTANTS.sessions.maxActivePerUser`, as chaves
`auth:sessions:v2:{userId}` / `auth:sessions:{userId}`, os scripts Lua de criação/rotação/revogação
ou quando o shim `DB-COMPAT-007` for removido após o gate de rollout.
