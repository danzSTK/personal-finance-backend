---
area: auth
type: decision
status: current
issue: 171
related:
  - ./stateful-refresh-token-in-redis.md
  - ../flows/refresh-token-rotation.md
  - ../concepts/refresh-token.md
  - ../reference/redis-keys.md
---

# Detecção de Replay de Refresh Token

## Contexto

Antes desta decisão, `JwtRefreshStrategy` respondia `401` quando a sessão não existia, então o ramo de revogação em massa do use case nunca executava, e a rotação lia (`GET`) e removia (`DEL`) a sessão em comandos separados: duas requisições concorrentes com o mesmo token geravam duas sessões válidas.

A primeira versão da correção gravava um marcador `auth:rt-rotated:{userId}:{jti}` a cada rotação. Isso torna a memória **O(rotações)**: o access token vive 15 minutos, então um cliente ativo rota até ~96 vezes por dia, e cada marcador vive até 7 dias. O Redis operacional tem `maxmemory 80mb` com `noeviction`; ao encher, escritas (sign-in, refresh, throttler) passam a falhar. Por isso a abordagem foi trocada por uma **família de refresh token**.

## Decisão

1. **Um único ponto de decisão.** A strategy valida apenas o token (assinatura, expiração, `jti`, `credentialVersion`) e extrai `fid`. `RefreshTokensUseCase` decide entre rotação, `401` simples e replay a partir do resultado da rotação.
2. **Família por login.** Todo refresh token carrega o claim `fid` (UUID): gerado em sign-up, sign-in, OAuth e em qualquer emissão de login (`GenerateTokenUseCase.execute`) e **preservado** em cada rotação (`GenerateTokenUseCase.rotate`). A chave `auth:rt-family:{userId}:{fid}` guarda o `jti` do **único** token vivo da cadeia, com TTL igual ao do refresh, renovado a cada rotação. Existe uma chave por sessão ativa, nunca uma por rotação.
3. **Rotação atômica.** `ISessionRepository.rotateSession` executa um script Lua que, em uma única operação: (a) família existe e o `jti` atual é o do token apresentado → remove `auth:rt:{userId}:{jti}` e o `jti` de `auth:sessions:{userId}`, grava a nova sessão (`auth:rt:{userId}:{novoJti}`), adiciona o novo `jti` ao índice e aponta a família para o novo `jti` → `CONSUMED`; (b) família existe e o `jti` atual é outro → `REPLAYED`, sem escrever nada; (c) família ausente → `NOT_FOUND`. O `jti` novo é gerado antes (`GenerateTokenUseCase`) e passado ao script, e os tokens só são devolvidos quando o resultado é `CONSUMED`: não existe janela em que dois tokens válidos coexistam, e um replay não deixa sessão residual.
4. **Resposta ao replay.** `401` com `POTENTIAL_SESSION_HIJACKING`, revogação de todas as sessões e famílias (`revokeAllSessions`) e incremento de `users.credential_version` (leitura com `FOR UPDATE` + `User.incrementCredentialVersion` + `save`, o mesmo caminho da troca de senha), o que invalida access tokens vivos e a cadeia de refresh mais recente. Replay de qualquer token anterior da cadeia (R1 depois de R1→R2→R3) é detectado, porque a família só conhece o `jti` atual.
5. **Logout, revogação manual e revogação total removem a(s) família(s).** A sessão guarda o `fid` no valor JSON de `auth:rt:{userId}:{jti}` (campo `familyId`, nunca exposto em `GET /auth/sessions`), então `DELETE /auth/sessions/:jti` e logout, que só conhecem o `jti`, localizam a família. A família só é removida se ainda apontar para aquele `jti`: apresentar um `jti` obsoleto não encerra a cadeia viva. Reapresentar um token de sessão encerrada é `NOT_FOUND` (`401` simples), sem revogar outras sessões.
6. **Tokens legados sem `fid`** (emitidos antes do deploy): a rotação decide pela existência da sessão `auth:rt:{userId}:{jti}`, sem detecção de replay (reapresentar um token legado já rotacionado é `NOT_FOUND`), e o novo token já sai com família nova. A janela de tolerância é no máximo o TTL do refresh (7 dias) após o deploy.
7. **Sem janela de tolerância.** Refreshes concorrentes com o mesmo token: exatamente um vence, o outro é replay e revoga tudo, inclusive a sessão recém-criada. O frontend deve serializar refresh entre abas.
8. **Contrato HTTP inalterado.** `GET /auth/sessions` e `DELETE /auth/sessions/:jti` continuam por `jti`; apenas o refresh token ganha o claim `fid`.

## Memória (medida e estimada)

Medido com `MEMORY USAGE` no Redis 7 local, chaves com UUIDs reais:

| Chave                                               | Bytes (aprox.) | Quantidade                   |
| --------------------------------------------------- | -------------: | ---------------------------- |
| `auth:rt-rotated:{userId}:{jti}` (abordagem antiga) |            136 | 1 por **rotação**            |
| `auth:rt:{userId}:{jti}` (sessão + `familyId`)      |            328 | 1 por sessão                 |
| `auth:rt-family:{userId}:{fid}`                     |            176 | 1 por sessão                 |
| membro em `auth:sessions:{userId}` (UUID)           |        ~40 [1] | 1 por sessão                 |

[1] O conjunto base mede 144 bytes por usuário; o membro é estimado em ~40 bytes.

- **Abordagem antiga (marcador por `jti`):** um cliente que renova a cada 15 minutos acumula ~96 marcadores/dia × 7 dias = ~672 marcadores × 136 B ≈ **91 KB por sessão ativa**. Com `maxmemory 80mb` (83.886.080 B) a conta fecha em ~**920 sessões continuamente ativas** só para marcadores, antes de contar o restante do Redis.
- **Abordagem atual (família):** 328 + 176 + ~40 ≈ **545 B por sessão**, independente do número de rotações (a rotação sobrescreve as mesmas chaves de família e troca a sessão por outra de tamanho equivalente). O mesmo orçamento comporta ~**150 mil sessões ativas**. O crescimento é **O(sessões ativas)** e limitado pelo TTL de 7 dias.

## Alternativas descartadas

- **Marcador por `jti` (primeira versão).** Memória O(rotações), ver cálculo acima.
- **`GETDEL` simples.** Atômico, mas não remove o `jti` do índice de sessões e não distingue replay de token expirado/revogado.
- **Revogar tudo sempre que a sessão não existe.** Transformaria logout, expiração e revogação manual em sequestro, derrubando sessões legítimas de outros dispositivos.
- **Janela de tolerância para refresh concorrente.** Reduziria falsos positivos entre abas, mas mantém duas sessões válidas para o mesmo token e abre uma janela explorável; o produto optou por serializar no cliente.
- **Guardar a cadeia de `jti` por sessão.** Memória O(rotações) por família; a família só precisa do `jti` atual.

## Consequências

- Nova chave Redis `auth:rt-family:{userId}:{fid}`; `auth:rt-rotated:*` deixa de existir (ver [Chaves Redis](../reference/redis-keys.md)). O refresh token ganha o claim opcional `fid`.
- Os scripts multi-key usam chaves sem hash tag em comum; a implantação atual de Redis é de nó único. Migrar para Redis Cluster exigirá hash tags nessas chaves (ver [Hash tags para compatibilidade com Redis Cluster](../change-password/decisions/redis-cluster-hash-tags.md)).
- Como a revogação por `jti` lê a sessão antes de executar o script, uma rotação concorrente entre a leitura e o script pode deixar a sessão nova viva; é o mesmo risco de corrida revogação×rotação que já existia e se resolve no próximo refresh/replay.
- Qualquer reapresentação de um refresh token rotacionado por quem o possua (cliente legítimo desatualizado ou atacante) derruba todas as sessões do usuário e exige novo login.
- Falha ao incrementar `credential_version` após a revogação das sessões propaga erro `5xx`; as sessões já estão revogadas.
- Rollout: o código novo aceita tokens sem `fid` (legados) e escreve sessões compatíveis com o formato anterior (`familyId` é um campo extra no JSON da sessão), então o rollback de imagem continua funcionando; nenhuma migration de banco é envolvida.
