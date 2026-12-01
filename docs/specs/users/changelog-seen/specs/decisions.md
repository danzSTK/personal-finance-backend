---
area: users
type: spec-decisions
status: current
related:
  - ./requirements.md
  - ./design.md
---

# Decisions — Estado de Leitura do Changelog (`last_changelog_seen_at`)

## DEC-001 - Armazenar apenas `last_changelog_seen_at` (`timestamptz`) em `users` e manter conteúdo estático no frontend

Status: accepted

Decision:
Persistir somente a coluna `users.last_changelog_seen_at` (`timestamptz`, `nullable`) no backend e manter o catálogo visual de notas de atualização estático no frontend.

Reason:
Evita construir e manter um mini-CMS ou tabela `user_changelog_reads` no estágio atual do produto, mantendo sincronização entre dispositivos (web/mobile/outros navegadores) com custo operacional quase zero e sem acoplar o backend ao texto/layout de marketing das releases.

Impact:
O backend não precisa conhecer slugs ou versões do changelog do frontend; o frontend compara `publishedAt > max(lastChangelogSeenAt, createdAt)` para controlar badge e modal de novidades.

## DEC-002 - Endpoint `POST /users/me/changelog-seen` sem body com timestamp gerado no servidor e atualização atômica por coluna

Status: accepted

Decision:
Usar `POST /users/me/changelog-seen` sem body, retornando HTTP `200` com `{ object: "user.changelog_seen", lastChangelogSeenAt }` e executando um `UPDATE` atômico restrito exclusivamente à coluna `users.last_changelog_seen_at` com guarda monotônica (`CASE WHEN last_changelog_seen_at IS NULL OR last_changelog_seen_at < $2 THEN $2 ELSE last_changelog_seen_at END ... RETURNING last_changelog_seen_at`), seguido apenas de invalidação da chave Redis `users:id:*` (sem `findById` nem `save` do agregado inteiro). Adicionalmente, `UserMapper.toOrm` omite `lastChangelogSeenAt` para que saves concorrentes do agregado (`PATCH /users/me`, avatar, username) nunca sobrescrevam o marcador com um snapshot stale.

Reason:
Sem body controlável pelo cliente, elimina validações de formato/clock skew e risco de um cliente gravar datas futuras arbitrárias (ex.: `2099-01-01`) que silenciariam todas as novidades futuras. Além disso, persistir o agregado inteiro via `findById` + `save` criaria risco de lost update em mutações concorrentes de perfil ou `avatarAssetId` e permitiria que requisições simultâneas gravassem o menor timestamp por último. O `UPDATE ... RETURNING` em `READ COMMITTED` adquire row lock e reavalia a condição monotônica sobre a tupla mais recente, garantindo linearizabilidade e isolamento exclusivo à coluna.

Impact:
`MarkChangelogSeenUseCase` não carrega nem regrava o agregado `User`; `CachedUserRepository.markChangelogSeen` invalida `users:id:*` via `cache.del` (repopulando na próxima leitura). No frontend, cada entrada estática do changelog deve declarar `publishedAt` em UTC igual ou anterior ao horário real de publicação (nunca datas futuras).

## DEC-003 - Iniciar `last_changelog_seen_at` como `null` no banco e delegar piso `createdAt` ao cliente

Status: accepted

Decision:
Deixar `last_changelog_seen_at` como `null` para usuários novos e existentes até a primeira confirmação explícita, mantendo `createdAt` disponível em `UserProfileResponseDto`.

Reason:
Preserva semântica fiel ("nunca confirmou leitura") e evita backfill na tabela `users`. Como `createdAt` já é retornado em `GET /users/me`, o frontend calcula `max(lastChangelogSeenAt, createdAt)` para evitar exibir badges históricos a usuários recém-cadastrados.

Impact:
Migration puramente de metadado (`ADD COLUMN ... TIMESTAMPTZ`), instantânea e 100% compatível com rollback para `v0.2.0`.
