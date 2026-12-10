# `refresh-token-rotation.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/refresh-token-rotation.integration-spec.ts`.
- Categoria: integração de fluxo real.
- Objetivo: provar a rotação atômica do refresh token e a detecção de replay entre
  strategies, caso de uso, script Lua no Redis e `users.credential_version` no
  PostgreSQL.
- Fora de escopo: controller HTTP, guards globais, cookies, throttling e
  `AppExceptionFilter` (o mapeamento HTTP dos erros é coberto por unitários e pela
  prova ao vivo na API).

## Comportamentos comprovados

- rotação normal: a sessão antiga é consumida, a nova existe e é a única em
  `auth:sessions:{userId}`, `credential_version` não muda, o `fid` é preservado e
  `auth:rt-family:{userId}:{fid}` aponta para o novo `jti` com TTL renovado
  limitado ao TTL do refresh;
- replay de um refresh token já rotacionado responde `PotentialSessionHijackingError`
  (`401`), esvazia `auth:sessions:{userId}`, incrementa `credential_version`,
  derruba o access token antigo, o access token da cadeia nova e as sessões de outros
  dispositivos, e rejeita o refresh token mais recente da cadeia;
- replay do primeiro token depois de várias rotações (R1→R2→R3, replay de R1) também
  é detectado e revoga sessões e famílias;
- após N rotações de duas sessões existem exatamente duas chaves de família, duas
  sessões `auth:rt:*` e nenhuma chave `auth:rt-rotated:*`;
- token legado (sem `fid`, sem chave de família) rotaciona para uma família nova,
  e reapresentá-lo responde `InvalidRefreshTokenError` sem revogar nada;
- revogação por `jti` e revogação total removem as famílias; revogar um `jti`
  obsoleto não encerra a cadeia viva; `getActiveSessions` não expõe o `fid`;
- dois refreshes concorrentes (`Promise.allSettled`) com o mesmo token resultam em
  exatamente um sucesso e um replay; os tokens do vencedor passam a ser rejeitados
  (sem janela de tolerância);
- logout remove a família e o refresh seguinte com o token encerrado responde
  `InvalidRefreshTokenError` sem revogar outras sessões, sem alterar `credential_version` e mantendo a outra
  sessão utilizável;
- sessão cuja chave e família Redis expiraram responde `InvalidRefreshTokenError` sem revogar
  outras sessões.

## Composição

Componentes reais:

- `GenerateTokenUseCase`, `RefreshTokensUseCase` e `LogoutUseCase`;
- `RedisSessionRepository` e o script `consume-refresh-session`;
- `JwtStrategy` e `JwtRefreshStrategy`, chamadas com payloads obtidos por
  `JwtService.verify` (equivalente ao Passport);
- `CachedUserRepository`, `UserRepository`, invalidator Redis, `FindUserByIdUseCase`;
- entidades, mappers e migrations TypeORM.

Mockados: apenas o `Logger.warn` do Nest, silenciado para não poluir a saída. A
configuração JWT usa secrets e issuer sintéticos.

## Dependências de execução

| Dependência | Versão                        | Provisionamento | Obrigatória |
| ----------- | ----------------------------- | --------------- | ----------- |
| Docker      | compatível com Testcontainers | host/runner     | sim         |
| PostgreSQL  | `16-alpine`                   | Testcontainers  | sim         |
| Redis       | `7-alpine`                    | Testcontainers  | sim         |

- Rede externa da aplicação: nenhuma.
- Credenciais reais: nenhuma.
- Portas: efêmeras, retornadas pelo Testcontainers.
- As dependências já existem no job `Integration tests`; nenhuma mudança de
  pipeline foi necessária.

## Isolamento e cleanup

Cada cenário cria usuário com e-mail sintético próprio e o Redis é limpo antes de
cada cenário (`FLUSHDB`). O teardown fecha Redis e DataSource e remove os dois
containers, tolerando inicialização parcial.

## Execução

```bash
# Diagnóstico direcionado
npm run test:integration -- --runTestsByPath test/refresh-token-rotation.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests`.
- Falhas de ambiente conhecidas: Docker indisponível ou download das imagens
  bloqueado.

## Quando atualizar

Atualizar esta página quando mudarem o script de consumo, as chaves
`auth:rt:*`/`auth:rt-family:*`/`auth:sessions:*`, a resposta ao replay, o uso de
`credential_version`, as strategies ou o provisionamento.
