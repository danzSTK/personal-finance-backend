---
area: users
type: reference
status: current
related:
  - ../../auth/concepts/auth-provider.md
  - ../../auth/reference/redis-keys.md
  - ../../tests/integration/users-password-hash-cache-postgres-redis.md
---

# Hash de senha e cache de usuário

O hash bcrypt local vive em `auth_providers.password_hash` e nunca faz parte do
estado de leitura comum do usuário.

## Regras

- `AuthProviderOrmEntity.passwordHash` usa `{ select: false }`: `findById`, `findByEmail`,
  `findByUserName`, `findByAuthProvider` e `findByIdForUpdate` não carregam o hash.
- Um provider carregado sem hash tem `passwordHash === undefined` no domínio
  (`AuthProvider.isPasswordHashLoaded() === false`). `null` continua significando
  "sem hash" (provider OAuth). `CredentialsAuthProvider.passwordHash` lança erro se lido
  sem o hash ter sido carregado, evitando comparar contra um valor ausente.
- Caminhos dedicados, sem cache, carregam o hash e respeitam `options.manager`:
  - `IUserRepository.findCredentialsByEmail(email, options?)` — `ValidateCredentialsUseCase` (sign-in);
  - `IUserRepository.findByIdWithCredentialsForUpdate(id, { manager })` — `ChangeUserPasswordUseCase`
    (trava a linha de `users` com `FOR UPDATE` e depois carrega os providers com o hash).
- `LinkEmailProviderUseCase` e a verificação de e-mail não leem o hash: usam `findByIdForUpdate`.
- `save()` preserva o hash persistido: ao mapear um provider cujo hash não foi carregado, o
  `AuthProviderMapper.toOrm` omite a coluna (o TypeORM não a inclui no `UPDATE`). O hash só é
  escrito quando foi carregado/alterado (troca de senha) ou ao criar o provider.
- `CachedUserRepository` nunca serializa `passwordHash`; o payload em Redis contém apenas dados
  de perfil e metadados dos providers. As leituras por caminho de credenciais não passam pelo cache.

## Chave de cache versionada

O cache de perfil usa `CacheKeys.users.byId` = `users:v2:id:<userId>`. A chave antiga
`users:id:<userId>` (formato que continha `passwordHash`) deixou de ser lida ou escrita; entradas
remanescentes expiram pelo TTL padrão de 5 minutos (e, durante um rollout com instâncias na
versão anterior, essas instâncias continuam gravando a chave antiga até serem substituídas).
Os índices `users:email-index:*` e `users:username-index:*` guardam apenas o `userId` e não mudaram.

## Teste

[`users-password-hash-cache-postgres-redis`](../../tests/integration/users-password-hash-cache-postgres-redis.md)
prova com PostgreSQL e Redis reais que leituras comuns não trazem o hash, que o JSON do Redis não
o contém, que sign-in, troca de senha e vínculo de e-mail funcionam e que salvar um usuário
carregado sem hash o preserva.
