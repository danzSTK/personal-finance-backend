# `google-oauth-state-redis.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/google-oauth-state-redis.integration-spec.ts`
- Categoria: integração.
- Objetivo: validar contra Redis real o `GoogleOAuthStateStore` que protege os
  fluxos OAuth do Google (login e vínculo): TTL, uso único atômico e correlação
  com o navegador e a sessão.
- Fora de escopo: PostgreSQL, NestJS, guards HTTP, Passport e o Google real (os
  contratos HTTP estão em [google-login e2e](../e2e/google-login.md)).

## Comportamentos comprovados

- o `state` é gravado em `auth:google-oauth-state:{flow}:{state}` com TTL positivo
  de no máximo 10 minutos, o nonce do cookie não aparece no valor e nenhuma outra
  chave é criada;
- entre 10 callbacks concorrentes do mesmo `state`, exatamente um o consome;
- `state` expirado é rejeitado;
- cookie ausente ou divergente rejeita e queima o `state` (reuso posterior falha);
- no vínculo, sessão de outro usuário é rejeitada e a do usuário que iniciou
  expõe o `userId` ao `GoogleLinkStrategy`;
- `state` de login não é aceito no vínculo e vice-versa.

## Composição

- Componentes reais: `redis:7-alpine`, ioredis, `RedisService` e
  `GoogleOAuthStateStore`.
- Componentes mockados: apenas a resposta Express (`cookie`/`clearCookie`).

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
npm run test:integration -- --runTestsByPath test/google-oauth-state-redis.integration-spec.ts
npm run test:integration
```

- Job de CI: `Integration tests`.
- Falhas de ambiente: Docker indisponível ou download da imagem bloqueado.

## Quando atualizar

Atualizar quando mudarem a chave Redis, o TTL, o formato do registro, o cookie de
`state` ou as regras de verificação do `GoogleOAuthStateStore`.
