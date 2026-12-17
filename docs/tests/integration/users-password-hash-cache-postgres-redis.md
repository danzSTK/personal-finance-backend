# `users-password-hash-cache-postgres-redis.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/users-password-hash-cache-postgres-redis.integration-spec.ts`
- Categoria: integração
- Objetivo: comprovar com PostgreSQL e Redis reais que o hash de senha não é carregado em
  leituras comuns nem gravado no cache de usuário, e que sign-in, troca de senha e vínculo de
  e-mail continuam funcionando pelos caminhos dedicados de credenciais.
- Fora de escopo: controllers HTTP, sessões/JWT, eventos e filas.

## Comportamentos comprovados

- `findById`, `findByEmail` e `findByAuthProvider` (com e sem cache) devolvem providers sem hash
  carregado; o JSON em `users:v2:id:<id>` não contém `passwordHash` nem hash bcrypt; nenhuma chave
  `users:*` contém hash.
- Entrada gravada na chave legada `users:id:<id>` não é lida.
- Sign-in (`ValidateCredentialsUseCase`) funciona com cache populado e rejeita senha incorreta.
- Salvar usuário carregado sem hash (repositório base, repositório com cache e dentro de
  transação) preserva `auth_providers.password_hash` e o login continua válido; provider Google
  continua com hash `null`.
- Troca de senha pelo caminho `findByIdWithCredentialsForUpdate` grava o novo hash; a senha antiga
  deixa de valer e as leituras seguintes continuam sem hash.
- `LinkEmailProviderUseCase` vincula `EMAIL` a conta Google-only, habilita sign-in e não grava hash
  no cache.

## Composição

- Componentes reais: PostgreSQL, Redis, migrations, `UserRepository`, `CachedUserRepository`,
  `RedisUserCacheInvalidator`, bcrypt, `ValidateCredentialsUseCase`, `LinkEmailProviderUseCase`.
- Componentes mockados: nenhum.

## Dependências de execução

| Dependência | Versão                        | Provisionamento      | Obrigatória |
| ----------- | ----------------------------- | -------------------- | ----------- |
| PostgreSQL  | 16-alpine                     | Testcontainers       | sim         |
| Redis       | 7-alpine                      | Testcontainers       | sim         |
| Docker      | compatível com Testcontainers | host local/runner CI | sim         |

- Docker: obrigatório.
- Rede externa: somente para obter as imagens quando ausentes.
- Credenciais reais: não; containers usam credenciais efêmeras.
- Portas: efêmeras atribuídas pelo Testcontainers.

## Isolamento e cleanup

Cada execução cria banco e Redis descartáveis e usuários sintéticos com UUID. `afterAll`
desconecta o cliente Redis, encerra a conexão e remove os containers.

## Execução

```bash
# Diagnóstico direcionado
npx jest --config ./test/jest-integration.json --runInBand users-password-hash-cache-postgres-redis.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests`.
- Falhas de ambiente conhecidas: Docker indisponível ou download das imagens bloqueado.

## Quando atualizar

Atualizar esta página quando mudarem o formato do cache de usuário, a chave `users:v2:id:*`, os
caminhos de credenciais do repositório, o mapeamento do hash em `save()`, schema, dependências,
timeout ou cleanup.
