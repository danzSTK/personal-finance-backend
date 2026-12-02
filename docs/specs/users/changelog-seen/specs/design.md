---
area: users
type: spec-design
status: current
related:
  - ./requirements.md
  - ./decisions.md
  - ../../../../database/schema.md
  - ../../../../database/migration-rollout.md
  - ../../../../platform/response-objects/response-objects.md
---

# Design — Estado de Leitura do Changelog (`last_changelog_seen_at`)

## Classificação de Rollout e Matriz N / N+1

- **Tipo de mudança:** **Expand** (coluna aditiva `nullable`, sem necessidade de shim ou contract futuro).
- **Code N:** `v0.2.0`
- **Code N+1:** `v0.3.0`

| Combinação | Compatível? | Motivo / Ordem |
| --- | --- | --- |
| Code N (`v0.2.0`) antes da migration | sim | baseline |
| Code N (`v0.2.0`) depois da migration | **sim** | coluna é `nullable` e ignorada por `UserOrmEntity` da `v0.2.0` |
| Code N+1 (`v0.3.0`) antes da migration | não | `UserOrmEntity` mapeia `last_changelog_seen_at`; deploy executa migration antes da ativação |
| Code N+1 (`v0.3.0`) depois da migration | **sim** | estado alvo |

## Banco de Dados e Migration

### Migration: `1789100200000-AddUserLastChangelogSeenAt.ts`

- `up`:
  ```sql
  ALTER TABLE "users"
  ADD COLUMN "last_changelog_seen_at" TIMESTAMP WITH TIME ZONE;
  ```
- `down`:
  ```sql
  ALTER TABLE "users"
  DROP COLUMN IF EXISTS "last_changelog_seen_at";
  ```
- **Lock e performance:** adicionar coluna `nullable` sem default volátil em PostgreSQL 16 é uma operação instantânea de catálogo (sem reescrita de tabela).
- **Índices:** não há consulta por `last_changelog_seen_at`; nenhum índice adicional é necessário.
- **Impacto em `docs/database/schema.md`:** adicionar coluna `last_changelog_seen_at` (`timestamptz`, `nullable`) na tabela `users`.

## Arquitetura e Camadas Tocadas (`users`)

### Domain (`api/src/modules/users/domain/`)

- **`entities/user.entity.ts`**:
  - Adicionar `lastChangelogSeenAt?: Date | null;` em `UserProps` (default interno `null` no getter para preservar ergonomia em fábricas e testes existentes).
  - Getter `get lastChangelogSeenAt(): Date | null { return this.props.lastChangelogSeenAt ?? null; }`.
  - Método de domínio `markChangelogSeen(seenAt: Date): void` com guarda monotônica para coerência em memória do agregado, e inclusão de `lastChangelogSeenAt: this.lastChangelogSeenAt` em `jsonObject`.
- **`repositories/user.respository.interface.ts`**:
  - Adicionar método `markChangelogSeen(userId: string, seenAt: Date, options?: IRepositoryOptions): Promise<Date | null>` para atualização atômica por coluna sem regravar o agregado inteiro.

### Application (`api/src/modules/users/application/`)

- **Novo use-case `use-cases/mark-changelog-seen/`:**
  - `mark-changelog-seen.dto.ts`:
    - `MarkChangelogSeenInput { userId: string }`
    - `MarkChangelogSeenOutput { lastChangelogSeenAt: Date }`
  - `mark-changelog-seen.use-case.ts`:
    - Gera `seenAt = new Date()` no servidor e delega diretamente para `IUserRepository.markChangelogSeen(input.userId, seenAt)` (sem carregar nem salvar o agregado completo via `findById`/`save`, evitando lost updates em perfil ou `avatarAssetId`).
    - Se `markChangelogSeen` retornar `null` (usuário inexistente), lança `UserNotFoundError`.
    - Retorna `{ lastChangelogSeenAt }`.
- Registrar e exportar `MarkChangelogSeenUseCase` em `UsersCoreModule` (`users-core.module.ts`).

### Infrastructure (`api/src/modules/users/infrastructure/`)

- **`persistence/user-orm-entity.ts`**:
  ```ts
  @Column({ name: 'last_changelog_seen_at', type: 'timestamptz', nullable: true, default: null })
  lastChangelogSeenAt!: Date | null;
  ```
- **`mappers/user.mapper.ts`**:
  - `toDomain`: `lastChangelogSeenAt: entity.lastChangelogSeenAt ?? null`
  - `toOrm`: omite `lastChangelogSeenAt` intencionalmente para que saves genéricos (`PATCH /users/me`, avatar, username, etc.) não sobrescrevam o marcador gravado atomicamente por `markChangelogSeen` (e para que novos `INSERT`s usem `DEFAULT NULL`).
- **`persistence/user.repository.ts`**:
  - Implementar `markChangelogSeen(userId, seenAt, options)` com um único `UPDATE "users" SET "last_changelog_seen_at" = CASE WHEN "last_changelog_seen_at" IS NULL OR "last_changelog_seen_at" < $2 THEN $2 ELSE "last_changelog_seen_at" END WHERE "id" = $1 RETURNING "last_changelog_seen_at"`.
  - Garante atomicidade, isolamento exclusivo à coluna `last_changelog_seen_at` (sem sobrescrever perfil/avatar) e linearizabilidade estrita sob concorrência em `READ COMMITTED` via row lock + EPQ.
- **`persistence/cached-user.repository.ts`**:
  - `CachedUser`: adicionar `lastChangelogSeenAt?: string | null;`
  - `serializeUser`: `lastChangelogSeenAt: user.lastChangelogSeenAt ? user.lastChangelogSeenAt.toISOString() : null`
  - `hydrateUser`: `lastChangelogSeenAt: cached.lastChangelogSeenAt ? new Date(cached.lastChangelogSeenAt) : null` (100% retrocompatível com entradas Redis da `v0.2.0`).
  - `markChangelogSeen`: delega para `this.userRepository.markChangelogSeen(userId, seenAt, options)`, retorna `null` sem alterar cache se usuário não existir, e caso contrário invalida `CacheKeys.users.byId(userId)` (`cache.del`) sem reescrever snapshot completo potencialmente obsoleto.

### Presentation e Contrato HTTP

- **`api/src/common/models/constants/response-object.constants.ts`**:
  - Adicionar `USER_CHANGELOG_SEEN: 'user.changelog_seen'`.
- **`api/src/common/dto/user-profile.response.dto.ts`**:
  - Adicionar `@ApiProperty({ ..., nullable: true }) lastChangelogSeenAt!: Date | null;`
  - Popular em `fromEntity`: `dto.lastChangelogSeenAt = user.lastChangelogSeenAt;`
- **Novo DTO `api/src/modules/users/presentation/dto/mark-changelog-seen.response.dto.ts`**:
  ```ts
  export class MarkChangelogSeenResponseDto {
    @ApiProperty({ example: RESPONSE_OBJECT_TYPES.USER_CHANGELOG_SEEN })
    object!: typeof RESPONSE_OBJECT_TYPES.USER_CHANGELOG_SEEN;

    @ApiProperty({ format: 'date-time', example: '2026-12-01T18:05:00.000Z' })
    lastChangelogSeenAt!: Date;
  }
  ```
- **`api/src/modules/users/presentation/http/users.controller.ts`**:
  - Atualizar schema Swagger de `GET /users/me` incluindo `lastChangelogSeenAt` (`type: 'string', format: 'date-time', nullable: true`).
  - Adicionar rota:
    ```ts
    @Post('me/changelog-seen')
    @HttpCode(HttpStatus.OK)
    @ApiCookieAuth('accessToken')
    @ApiOperation({ summary: 'Registrar visualização do changelog pelo usuário autenticado' })
    @ApiResponse({ status: 200, type: MarkChangelogSeenResponseDto })
    @ApiResponse({ status: 401, type: PlatformErrorResponseDto })
    @ApiResponse({ status: 404, type: PlatformErrorResponseDto })
    async markChangelogSeen(@CurrentUser() user: User): Promise<MarkChangelogSeenResponseDto>
    ```

## Segurança e Multi-Tenancy

- A rota atua exclusivamente sobre o usuário autenticado (`@CurrentUser() user.id`), eliminando risco de IDOR/BOLA.
- O timestamp é gerado exclusivamente pelo servidor (sem payload controlável pelo cliente).
- Protegida pelo guard global JWT + throttling global padrão da aplicação.
- Nenhum dado sensível ou PII adicional em logs ou cache.

## Estratégia de Testes

- **Unitários:**
  - `user-changelog-seen.spec.ts`: `lastChangelogSeenAt` inicia `null`, `markChangelogSeen` atualiza para instante mais recente e não regride para instante mais antigo.
  - `mark-changelog-seen.use-case.spec.ts`: chama `markChangelogSeen` sem `findById`/`save`, preserva timestamp monotônico retornado pelo repositório e lança `UserNotFoundError` quando retorna `null`.
  - `user.mapper.spec.ts`: valida que `UserMapper.toDomain` mapeia `lastChangelogSeenAt` (`Date` e `null`) e que `UserMapper.toOrm` omite `lastChangelogSeenAt` para preservar monotonicidade contra saves genéricos.
  - `user.repository.spec.ts`: valida `UPDATE ... RETURNING` restrito a `last_changelog_seen_at`, uso de `options.manager` e retorno `null` quando usuário não existe.
  - `cached-user.repository.spec.ts`: hidratação retrocompatível (entrada sem `lastChangelogSeenAt` hidrata como `null`) e `markChangelogSeen` invalidando `users:id:*` sem `cache.set`.
- **E2E HTTP (`api/test/user-changelog-seen.e2e-spec.ts`):**
  - `GET /users/me` retorna `lastChangelogSeenAt`.
  - `POST /users/me/changelog-seen` retorna `200` com `object: 'user.changelog_seen'` e `lastChangelogSeenAt` ISO UTC.
  - `401` sem sessão autenticada.
- **Integração PostgreSQL:**
  - Validar `1789100200000-AddUserLastChangelogSeenAt` em PostgreSQL 16 real (`up -> down -> up`, `INSERT` estilo `v0.2.0` omitindo a coluna após `up`, e persistência de `timestamptz` após `up`) e validar atomicidade/monotonicidade de `UserRepository.markChangelogSeen` sem sobrescrever mutações concorrentes em perfil ou avatar.

## Impacto em Documentação

- `docs/database/schema.md`: adicionar coluna `last_changelog_seen_at` em `users`.
- `docs/users/README.md` e `docs/users/flows/mark-changelog-seen.md`: documentar o fluxo e a regra de corte com `createdAt`.
- `docs/integrations/auth/get-me.md`: incluir `lastChangelogSeenAt` no exemplo e explicação.
- `docs/integrations/users/README.md` e `docs/integrations/users/mark-changelog-seen.md`: documentar `POST /users/me/changelog-seen`.
- `docs/tests/**`: documentar qualquer nova suíte E2E/integração conforme `test-suite-governance`.
