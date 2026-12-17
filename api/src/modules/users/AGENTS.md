# Módulo Users — Instruções Locais

Este módulo é responsável pelo perfil do usuário, preferências cadastrais e pelo vínculo lógico do avatar do usuário com o módulo de assets.

## Documentação Obrigatória
Antes de planejar ou alterar código neste módulo, leia:
- `docs/specs/` de usuários e cadastro.
- `docs/assets/README.md` e `docs/assets/flows/delete-asset.md` — Regras de vínculo com `avatar_asset_id`.
- `docs/architecture/module-boundaries.md` — Limites e dívida técnica documentada.

## Regras de Domínio e Invariantes
- **Vínculo com Avatar:** O agregado `User` guarda apenas a referência lógica `avatar_asset_id`. Ao atualizar ou remover o avatar, emite eventos de domínio (`UserAvatarUpdatedEvent` / `UserAvatarRemovedEvent`) gravados na Transactional Outbox na mesma transação PostgreSQL.
- **Isolamento de Storage:** O módulo de usuários não deve acoplar lógica direta de exclusão física no Cloudflare R2; isso é delegado aos handlers de outbox e ao reconciliador de assets.
- **Hash de Senha:** `auth_providers.password_hash` usa `{ select: false }`; leituras comuns e o cache `CachedUserRepository` (chave `users:v2:id:<id>`) nunca carregam nem serializam o hash. Fluxos que precisam dele usam `findCredentialsByEmail` / `findByIdWithCredentialsForUpdate` (sem cache). Provider carregado sem hash tem `passwordHash === undefined` e `AuthProviderMapper.toOrm` omite a coluna para que `save()` preserve o valor persistido. Ver `docs/users/reference/credentials-and-cache.md`.
- **Validação de Perfil:** Dados cadastrais (nome, preferências) seguem as regras encapsuladas no domínio de `User` com normalização de strings e validação de limites de tamanho. `firstName` é exibido em e-mails transacionais e segue a allowlist de `USER_FIRST_NAME_REGEX` (letras Unicode, espaço, hífen, apóstrofo; 2–50) em `User.create`/`changerFirstName` e nos DTOs; `reconstitute` não valida (dados legados). Ver `docs/users/reference/invariants.md`.
