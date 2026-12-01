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

## DEC-002 - Endpoint `POST /users/me/changelog-seen` sem body com timestamp gerado no servidor

Status: accepted

Decision:
Usar `POST /users/me/changelog-seen` sem body, retornando HTTP `200` com `{ object: "user.changelog_seen", lastChangelogSeenAt }` e gravando `now()` UTC do servidor com guarda monotônica.

Reason:
Sem body controlável pelo cliente, elimina validações de formato/clock skew e risco de um cliente gravar datas futuras arbitrárias (ex.: `2099-01-01`) que silenciariam todas as novidades futuras. A guarda monotônica impede regressão em requisições concorrentes.

Impact:
No frontend, cada entrada estática do changelog deve declarar `publishedAt` em UTC igual ou anterior ao horário real de publicação (nunca datas futuras).

## DEC-003 - Iniciar `last_changelog_seen_at` como `null` no banco e delegar piso `createdAt` ao cliente

Status: accepted

Decision:
Deixar `last_changelog_seen_at` como `null` para usuários novos e existentes até a primeira confirmação explícita, mantendo `createdAt` disponível em `UserProfileResponseDto`.

Reason:
Preserva semântica fiel ("nunca confirmou leitura") e evita backfill na tabela `users`. Como `createdAt` já é retornado em `GET /users/me`, o frontend calcula `max(lastChangelogSeenAt, createdAt)` para evitar exibir badges históricos a usuários recém-cadastrados.

Impact:
Migration puramente de metadado (`ADD COLUMN ... TIMESTAMPTZ`), instantânea e 100% compatível com rollback para `v0.2.0`.
