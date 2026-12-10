---
area: database
type: reference
status: current
---

# Schema do Banco

Esta nota descreve o schema esperado após aplicar as migrations atuais do projeto.

Fonte de verdade usada para esta documentação:

- Entidades registradas em `api/src/config/entities.ts`.
- Migrations em `api/src/database/migrations/`.
- Regras de domínio já documentadas em [Auth](../auth/README.md) e [Accounts](../accounts/README.md).

Tabelas internas criadas pelo TypeORM, como a tabela de controle de migrations, não entram neste documento.

## Visão Geral

| Tabela            | Responsabilidade                                                                    |
| ----------------- | ----------------------------------------------------------------------------------- |
| `users`           | Identidade principal do usuário dentro do sistema.                                  |
| `auth_providers`  | Formas de autenticação vinculadas a um usuário, como `EMAIL` e `GOOGLE`.            |
| `email_verification_challenges` | Desafios de confirmação de e-mail por token com expiração e consumo. |
| `password_change_events` | Eventos de segurança usados para auditoria e limites da alteração de senha. |
| `accounts`        | Contas financeiras do usuário, como `CASH`, `BANK`, `CREDIT_CARD` e `INVESTMENT`.   |
| `categories`      | Categorias financeiras e técnicas do usuário, incluindo receita, despesa, transferência, ajuste e investimento. |
| `budgets`         | Orçamentos mensais (`YYYY-MM`) de despesas definidos por categoria raiz ou subcategoria. |
| `transactions`    | Movimentações financeiras registradas para usuário, conta e categoria.              |
| `transaction_attachments` | Galeria e associação de comprovantes/anexos às transações.           |
| `fiscal_notes`    | Notas fiscais eletrônicas de consumidor (`NFC-e`) sanitizadas e vinculadas a despesas. |
| `fiscal_note_items` | Itens ordenados extraídos da NFC-e com quantidade e preço unitário de alta precisão. |
| `fiscal_note_payments` | Meios de pagamento ordenados registrados na NFC-e.                              |
| `assets`          | Metadados e ciclo de vida dos objetos armazenados no Object Storage.                 |
| `email_messages`  | Intenções idempotentes de envio de e-mails transacionais.                           |
| `outbox_messages` | Mensagens do transactional outbox para publicar eventos de domínio com resiliência. |

## Convenções e Topologia

- **Engine e Versão**: PostgreSQL 16 (`postgres:16.13-alpine`), executado em container Docker no Compose de produção com persistência no volume nomeado `app_postgresdata`.
- **Extensões**: A extensão `pgcrypto` é ativada pela migration inicial para suporte à geração de identificadores UUID via `gen_random_uuid()`.
- `id` usa `uuid` gerado no banco com `gen_random_uuid()`.
- `created_at` registra criação da linha.
- `updated_at` é atualizado pela função `set_updated_at()` via trigger nas tabelas criadas pelas migrations.
- Colunas `date` representam data civil (`DateOnly`) e não devem depender de timezone.
- Colunas `timestamptz` representam instantes (`Instant`) e devem ser trafegadas em UTC.
- Dados de domínio multi-tenant são ligados a `user_id`. Tabelas operacionais de integração podem usar identificadores de evento, aggregate ou chaves de idempotência, desde que não sejam expostas como recursos de usuário sem ownership explícito.
- Soft delete de transactions usa `deleted_at`.
- Arquivamento de cadastros usa `is_archived`/`archived_at` em `accounts` e `categories`.

## `users`

Representa a identidade principal do usuário. É a raiz que conecta autenticação, contas, categorias e transações.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador interno do usuário. É referenciado por quase todo dado multi-tenant. |
| `email` | `varchar(255)` | `not null` | E-mail principal do usuário. Também é usado como chave de busca no login por credenciais. |
| `user_name` | `varchar(255)` | `nullable` | Nome de usuário opcional para perfil/identificação pública. |
| `first_name` | `varchar(255)` | `nullable` | Primeiro nome do usuário. |
| `last_name` | `varchar(255)` | `nullable` | Sobrenome do usuário. |
| `status` | `varchar(50)` | `not null default 'PENDING_PROFILE'` | Estado operacional do usuário: `PENDING_PROFILE`, `PENDING_EMAIL_VERIFICATION`, `ACTIVE` ou `BLOCKED`. |
| `avatar_asset_id` | `uuid` | `nullable` | Referência ao asset que representa o avatar atual do usuário. |
| `credential_version` | `integer` | `not null default 1` | Versão durável incluída nos JWTs; seu incremento revoga logicamente todos os tokens anteriores. |
| `timezone` | `varchar(64)` | `not null default 'America/Sao_Paulo'` | Identificador IANA oficial do fuso horário do usuário usado para calcular a data civil ("hoje") e a competência mensal sem distorção de virada em UTC. |
| `last_changelog_seen_at` | `timestamptz` | `nullable` | Instante UTC da última confirmação de leitura do changelog pelo usuário; `null` enquanto nunca confirmada. |
| `created_at` | `timestamptz` | `not null default now()` | Quando o usuário foi criado. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização do usuário. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_users` | primary key | `id` | Garante identidade única da linha. |
| `CHK_users_status` | check | `status IN ('PENDING_PROFILE', 'PENDING_EMAIL_VERIFICATION', 'ACTIVE', 'BLOCKED')` | Impede estados de usuário fora do contrato do domínio. |
| `CHK_users_credential_version` | check | `credential_version > 0` | Mantém a versão usada para revogação global em um domínio válido. |
| `CHK_users_timezone_format` | check (`NOT VALID`) | `timezone ~ '^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+){0,2}$'` | Impõe formato sintático IANA seguro enquanto o catálogo oficial permanece sob governança exclusiva do backend. Adicionada como `NOT VALID` na migration `1789300000000-AddUserTimezoneAndBudgets.ts` (sem scan sob `ACCESS EXCLUSIVE` em `users`), protegendo imediatamente todas as novas escritas; validação posterior (`VALIDATE CONSTRAINT` sob `SHARE UPDATE EXCLUSIVE`) rastreada em [`DB-COMPAT-004`](../architecture/compatibility.md). |
| `UQ_074a1f262efaca6aba16f7ed920` | unique | `user_name` | Evita dois usuários com o mesmo `user_name`. A entidade declara o nome lógico `UQ_user_name`, mas a migration histórica criou esse nome automático. |
| `UQ_users_avatar_asset_id` | unique | `avatar_asset_id` | Impede que o mesmo asset seja usado como avatar atual por usuários diferentes. |
| `FK_users_avatar_asset` | foreign key | `avatar_asset_id -> assets.id ON DELETE SET NULL` | Mantém o usuário válido caso uma linha de asset seja removida fisicamente. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `idx_users_email` | `email`, unique | Busca rápida por e-mail e garantia de e-mail principal único. |
| `idx_users_status` | `status` | Filtra usuários por status, útil para consultas administrativas ou rotinas. |

### Relacionamentos

| Relacionamento | Regra | Utilidade |
| --- | --- | --- |
| `auth_providers.user_id -> users.id` | `ON DELETE CASCADE` | Remove providers quando o usuário é removido. |
| `email_verification_challenges.user_id -> users.id` | `ON DELETE CASCADE` | Remove challenges quando o usuário é removido. |
| `password_change_events.user_id -> users.id` | `ON DELETE CASCADE` | Remove eventos de alteração de senha quando o usuário é removido. |
| `accounts.user_id -> users.id` | `ON DELETE CASCADE` | Remove contas quando o usuário é removido. |
| `categories.user_id -> users.id` | `ON DELETE CASCADE` | Remove categorias quando o usuário é removido. |
| `budgets.user_id -> users.id` | `ON DELETE CASCADE` | Remove orçamentos quando o usuário é removido. |
| `transactions.user_id -> users.id` | `ON DELETE CASCADE` | Remove transações quando o usuário é removido. |
| `assets.user_id -> users.id` | `ON DELETE RESTRICT` | Exige que os objetos do usuário sejam tratados antes de remover sua identidade. |
| `fiscal_notes.user_id -> users.id` | `ON DELETE RESTRICT` | Impede remoção física de usuário enquanto houver notas fiscais associadas. |
| `users.avatar_asset_id -> assets.id` | `ON DELETE SET NULL` | Identifica o avatar atual sem fazer o módulo users armazenar dados do R2. |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_users_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |

## `auth_providers`

Representa um método de autenticação vinculado a um usuário. Um usuário pode ter `GOOGLE` e `EMAIL` ao mesmo tempo.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador do vínculo de autenticação. |
| `user_id` | `uuid` | `not null` | Dono do provider. |
| `provider` | `varchar(50)` | `not null` | Tipo do provider, como `EMAIL`, `GOOGLE` ou `APPLE`. |
| `provider_user_id` | `varchar(255)` | `not null` | Identificador externo ou lógico do provider. Para `EMAIL`, é o e-mail; para `GOOGLE`, é o id do Google. |
| `password_hash` | `varchar(255)` | `nullable` | Hash da senha para provider `EMAIL`. Deve ficar `null` para OAuth. |
| `created_at` | `timestamptz` | `not null default now()` | Quando o provider foi vinculado. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização do vínculo. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_auth_providers` | primary key | `id` | Garante identidade única da linha. |
| `UQ_auth_providers` | unique | `(provider, provider_user_id)` | Impede que o mesmo identificador de provider seja vinculado a mais de um usuário. |
| `FK_auth_providers_user` | foreign key | `user_id -> users.id ON DELETE CASCADE` | Garante que todo provider pertença a um usuário existente. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `idx_auth_providers_user_id` | `user_id` | Lista providers de um usuário com rapidez. |

### Observações

- A regra "`password_hash` deve existir para `EMAIL` e ser `null` para OAuth" hoje é garantida pelo domínio, não por `CHECK` no banco.
- A tabela não tem `CHECK` para limitar `provider`. O enum da aplicação inclui `EMAIL`, `GOOGLE` e `APPLE`.

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_auth_providers_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |

## `email_verification_challenges`

Representa desafios de confirmação de e-mail. O token em claro nunca é persistido; o banco guarda apenas o hash usado para lookup durante a confirmação.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador interno do challenge. |
| `user_id` | `uuid` | `not null` | Usuário dono do challenge. |
| `email` | `varchar(255)` | `not null` | E-mail que receberá o link de verificação, validado pelas mesmas regras do e-mail principal do usuário. |
| `purpose` | `varchar(50)` | `not null` | Finalidade do challenge. Inicialmente `EMAIL_VERIFICATION`. |
| `origin` | `varchar(30)` | `not null` | Origem persistida: `AUTOMATIC`, `MANUAL_RESEND` ou `LEGACY_UNKNOWN`; o default temporário foi removido na `v0.3.0` (`DB-COMPAT-001` `RETIRED`). |
| `token_hash` | `varchar(64)` | `not null` | SHA-256 hexadecimal do token. |
| `expires_at` | `timestamptz` | `not null` | Instante em que o token deixa de ser válido. |
| `consumed_at` | `timestamptz` | `nullable` | Instante de consumo do challenge. |
| `created_at` | `timestamptz` | `not null default now()` | Quando o challenge foi criado. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_email_verification_challenges` | primary key | `id` | Garante identidade única do challenge. |
| `FK_email_verification_challenges_user` | foreign key | `user_id -> users.id ON DELETE CASCADE` | Remove challenges quando o usuário é removido. |
| `CHK_email_verification_challenges_purpose` | check | `purpose IN ('EMAIL_VERIFICATION')` | Impede finalidades fora do contrato atual. |
| `CHK_email_verification_challenges_origin` | check | `origin IN ('AUTOMATIC', 'MANUAL_RESEND', 'LEGACY_UNKNOWN')` | Impede origens fora do contrato e preserva valor explícito para linhas históricas. |
| `CHK_email_verification_challenges_token_hash_length` | check | `length(token_hash) = 64` | Garante formato SHA-256 hexadecimal. |
| `CHK_email_verification_challenges_expiration` | check | `expires_at > created_at` | Garante challenge com validade futura. |
| `CHK_email_verification_challenges_consumed_after_created` | check | `consumed_at IS NULL OR consumed_at >= created_at` | Mantém coerência temporal do consumo. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `idx_email_verification_challenges_token` | `(purpose, token_hash)` | Lookup de confirmação por token. |
| `idx_email_verification_challenges_email_purpose_created_at` | `(email, purpose, created_at DESC)` | Diagnóstico histórico por destinatário e finalidade; cooldown e limite pertencem ao Redis. |
| `idx_email_verification_challenges_user_purpose_created_at` | `(user_id, purpose, created_at DESC)` | Diagnóstico e consultas por usuário. |
| `idx_email_verification_challenges_unconsumed_expiration` | `(purpose, expires_at) WHERE consumed_at IS NULL` | Suporte a limpeza/reconciliação futura de challenges abertos. |
| `UQ_email_verification_challenges_automatic_user_purpose` | `(user_id, purpose) WHERE origin = 'AUTOMATIC'`, unique | Garante um único challenge automático inicial por usuário e finalidade. |

### Observações

- A aplicação declara explicitamente `AUTOMATIC` ou `MANUAL_RESEND`; inserções sem `origin` são rejeitadas no banco após o contract da `v0.3.0` (`1789100000000-ContractEmailVerificationOriginDefault`, `DB-COMPAT-001` `RETIRED`).
- O valor `'LEGACY_UNKNOWN'` permanece permitido em `CHK_email_verification_challenges_origin` apenas para preservar eventuais linhas históricas.
- A tabela representa token, expiração, consumo e auditoria. Cooldown, janela móvel e barreira concorrente são estado operacional no Redis.

## `password_change_events`

Registra fatos de segurança da alteração de senha. A tabela sustenta o contador de falhas, o bloqueio por falhas repetidas, o cooldown e o limite de alterações concluídas.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador único do evento. |
| `user_id` | `uuid` | `not null` | Usuário ao qual o evento pertence. |
| `auth_provider_id` | `uuid` | `nullable` | Provider `EMAIL` envolvido. Permanece nullable para aceitar `ON DELETE SET NULL`. |
| `event_type` | `varchar(50)` | `not null` | Tipo do fato: falha da senha atual, senha alterada ou início de bloqueio por falhas. |
| `blocked_until` | `timestamptz` | `nullable` | Fim do bloqueio. Existe somente em `FAILED_ATTEMPTS_BLOCK_STARTED`. |
| `session_id` | `uuid` | `nullable` | Identificador estável da sessão que originou o evento, quando disponível. |
| `ip_address` | `inet` | `nullable` | IP normalizado da requisição para contexto de segurança. |
| `user_agent` | `varchar(512)` | `nullable` | User-Agent sanitizado e limitado da requisição. |
| `metadata` | `jsonb` | `not null default '{}'::jsonb` | Contexto adicional permitido, sem credenciais, tokens ou cookies. |
| `occurred_at` | `timestamptz` | `not null default now()` | Instante do fato e referência para as janelas temporais. |
| `created_at` | `timestamptz` | `not null default now()` | Instante de persistência da linha. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_password_change_events` | primary key | `id` | Garante identidade única do evento. |
| `FK_password_change_events_user` | foreign key | `user_id -> users.id ON DELETE CASCADE` | Garante ownership e acompanha a exclusão do usuário. |
| `FK_password_change_events_provider` | foreign key | `auth_provider_id -> auth_providers.id ON DELETE SET NULL` | Preserva o evento se apenas o provider for removido. |
| `CHK_password_change_events_type` | check | `event_type IN ('CURRENT_PASSWORD_FAILED', 'PASSWORD_CHANGED', 'FAILED_ATTEMPTS_BLOCK_STARTED')` | Impede tipos fora do contrato. |
| `CHK_password_change_events_block` | check | Bloqueio exige `blocked_until > occurred_at`; os demais eventos exigem `blocked_until IS NULL`. | Mantém coerência temporal e semântica do bloqueio. |
| `CHK_password_change_events_metadata` | check | `jsonb_typeof(metadata) = 'object'` | Garante metadata em formato de objeto JSON. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `idx_password_change_events_user_type_occurred_at` | `(user_id, event_type, occurred_at DESC)` | Sustenta falhas em 15 minutos, cooldown, alterações em 24 horas e consulta ao bloqueio anterior. |
| `idx_password_change_events_auth_provider_id` | `auth_provider_id` | Sustenta a FK ao remover um provider e consultas operacionais por provider. |

### Relacionamentos

| Relacionamento | Regra | Utilidade |
| --- | --- | --- |
| `password_change_events.user_id -> users.id` | `ON DELETE CASCADE` | Trata os eventos como dados de segurança pertencentes ao usuário. |
| `password_change_events.auth_provider_id -> auth_providers.id` | `ON DELETE SET NULL` | Mantém o histórico mesmo que o provider seja removido separadamente. |

### Observações

- A tabela é append-only e não possui `updated_at`.
- Cooldown e limite de três alterações são calculados a partir de `PASSWORD_CHANGED`; eles não criam eventos de bloqueio.
- `FAILED_ATTEMPTS_BLOCK_STARTED` representa somente um novo bloqueio iniciado por falhas repetidas da senha atual.
- IP, User-Agent e metadata exigem sanitização, allowlist e política de retenção.

## `account_templates`

Representa a identidade visual reutilizável de uma account. Templates institucionais são globais; templates customizados pertencem a um usuário. BrasilAPI e o CDN de origem não participam das leituras em runtime.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador estável do template. |
| `template_type` | `varchar(20)` | `not null` | `INSTITUTIONAL` ou `CUSTOM`. |
| `owner_user_id` | `uuid` | `nullable` | Owner do custom; nulo para institucional. |
| `catalog_key` | `varchar(80)` | `nullable` | Chave estável do catálogo institucional. |
| `name` | `varchar(255)` | `not null` | Nome de exibição. |
| `color_token` | `varchar(30)` | `nullable` | Token interpretado pelo frontend; obrigatório para institucional. |
| `icon_key` | `varchar(50)` | `nullable` | Ícone interno de template customizado. |
| `logo_storage_key` | `varchar(1024)` | `nullable` | Key relativa do SVG institucional no Object Storage. |
| `bank_code` | `smallint` | `nullable` | Código bancário curado da BrasilAPI. |
| `ispb` | `varchar(8)` | `nullable` | ISPB curado da BrasilAPI. |
| `is_active` | `boolean` | `not null default true` | Controla novas seleções sem quebrar referências existentes. |
| `created_at` | `timestamptz` | `not null default now()` | Criação. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_account_templates` | primary key | `id` | Identidade única. |
| `FK_account_templates_owner_user` | foreign key | `owner_user_id -> users.id ON DELETE CASCADE` | Remove templates privados junto ao owner. |
| `CHK_account_templates_type` | check | tipo em `INSTITUTIONAL`, `CUSTOM` | Protege o discriminador. |
| `CHK_account_templates_owner` | check | institucional sem owner; custom com owner | Protege ownership e escopo global. |
| `CHK_account_templates_institutional_metadata` | check | institucional exige catálogo, cor, logo, código e ISPB; custom não aceita metadados bancários/logo | Impede estados híbridos. |
| `CHK_account_templates_storage_key` | check | key nula ou não vazia e sem `/` inicial | Mantém key relativa. |
| `CHK_account_templates_ispb` | check | nulo ou oito dígitos | Protege formato do ISPB. |
| `CHK_account_templates_bank_code` | check | nulo ou `1..999` | Protege faixa do código. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `UQ_account_templates_catalog_key` | `catalog_key WHERE catalog_key IS NOT NULL`, unique | Seed idempotente e identidade institucional. |
| `UQ_account_templates_bank_code` | `bank_code WHERE template_type = 'INSTITUTIONAL'`, unique | Impede instituição duplicada por código. |
| `UQ_account_templates_ispb` | `ispb WHERE template_type = 'INSTITUTIONAL'`, unique | Impede instituição duplicada por ISPB. |
| `idx_account_templates_owner_user_id` | `owner_user_id WHERE template_type = 'CUSTOM'` | Busca privada por owner. |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_account_templates_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |

## `accounts`

Representa uma conta financeira do usuário. O saldo não é persistido aqui; ele é derivado de `initial_balance_cents + impactos de transactions`.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador da account. |
| `user_id` | `uuid` | `not null` | Dono da account. |
| `account_type` | `accounts_account_type_enum` | `not null` | Tipo da account: `CASH`, `BANK`, `CREDIT_CARD` ou `INVESTMENT`. |
| `name` | `varchar(255)` | `not null` | Nome exibido para o usuário. |
| `initial_balance_cents` | `bigint` | `not null default 0` | Saldo inicial em centavos usado no cálculo derivado do saldo. |
| `template_id` | `uuid` | `not null` | Referência obrigatória ao `account_template` de identidade visual da conta (`SET NOT NULL` na `v0.3.0`). |
| `include_in_total` | `boolean` | `not null default true` | Define se a conta entra em totais e relatórios agregados. |
| `is_archived` | `boolean` | `not null default false` | Indica se a account está arquivada. |
| `is_default` | `boolean` | `not null default false` | Indica a conta default do usuário. |
| `created_at` | `timestamptz` | `not null default now()` | Quando a account foi criada. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização da account. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_accounts` | primary key | `id` | Garante identidade única da account. |
| `FK_accounts_user` | foreign key | `user_id -> users.id ON DELETE CASCADE` | Garante que toda account pertença a um usuário existente. |
| `FK_accounts_template` | foreign key | `template_id -> account_templates.id ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED` | Preserva template referenciado e permite cascade transacional do usuário/custom. |
| `CHK_accounts_type` | check | `account_type IN ('CASH', 'BANK', 'CREDIT_CARD', 'INVESTMENT')` | Protege o domínio contra tipos fora do contrato. |
| `CHK_accounts_default_not_archived` | check | `NOT (is_default = true AND is_archived = true)` | Impede que uma account arquivada continue marcada como default. |
| `CHK_accounts_initial_balance_cents` | check | `initial_balance_cents >= 0` | Impede saldo inicial negativo. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `idx_accounts_user_id` | `user_id` | Lista contas por usuário. |
| `idx_accounts_template_id` | `template_id` | Join/rendering e verificação de referências. |
| `idx_accounts_user_not_archived` | `user_id WHERE is_archived = false` | Otimiza a listagem padrão de contas ativas/não arquivadas. |
| `UQ_accounts_user_default_active` | `user_id WHERE is_default = true AND is_archived = false`, unique | Garante no banco uma única account default ativa por usuário. |
| `UQ_accounts_user_cash` | `user_id WHERE account_type = 'CASH'`, unique | Garante no banco no máximo uma account `CASH` por usuário. |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_accounts_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |

## `categories`

Representa categorias financeiras do usuário. Categorias classificam transactions e carregam semântica financeira, como receita, despesa, transferência, ajuste ou investimento.

Mesmo categorias técnicas pertencem a um usuário. Isso mantém isolamento multi-tenant simples e evita registros globais compartilhados.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador da categoria. |
| `user_id` | `uuid` | `not null` | Dono da categoria. |
| `parent_id` | `uuid` | `nullable` | Categoria pai opcional para subcategorias (profundidade máxima de 2 níveis: raiz -> subcategoria). |
| `name` | `varchar(255)` | `not null` | Nome canônico normalizado usado para busca, agrupamento e unicidade. Exemplo: `alimentacao`. |
| `display_name` | `varchar(255)` | `not null` | Nome exibido para o usuário, preservando acento, espaços e capitalização. Exemplo: `Alimentação`. |
| `description` | `text` | `nullable` | Descrição opcional da categoria. |
| `type` | `varchar(20)` | `not null` | Tipo financeiro: `INCOME`, `EXPENSE`, `TRANSFER`, `ADJUSTMENT` ou `INVESTMENT`. |
| `color_token` | `varchar(30)` | `nullable` | Token visual oficial de cor validado pela aplicação. Não salva hexadecimal livre. |
| `icon_key` | `varchar(50)` | `nullable` | Token visual oficial de ícone validado pela aplicação. Não salva SVG nem nome de componente do frontend. |
| `is_system` | `boolean` | `not null default false` | Indica categoria estrutural do sistema, como categorias técnicas `TRANSFER` e `ADJUSTMENT`. |
| `include_in_reports` | `boolean` | `not null default true` | Define se a categoria gerenciável entra em relatórios agregados. Não altera a semântica técnica de `TRANSFER`/`ADJUSTMENT`. |
| `is_archived` | `boolean` | `not null default false` | Indica se a categoria foi arquivada e não deve aparecer nem ser usada por padrão. |
| `archived_at` | `timestamptz` | `nullable` | Momento de arquivamento quando `is_archived = true`. |
| `sort_order` | `integer` | `not null default 0` | Ordem estável para apresentação e organização no frontend. |
| `created_at` | `timestamptz` | `not null default now()` | Quando a categoria foi criada. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização da categoria. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_categories` | primary key | `id` | Garante identidade única da categoria. |
| `FK_categories_user` | foreign key | `user_id -> users.id ON DELETE CASCADE` | Garante que toda categoria pertença a um usuário existente. |
| `FK_categories_parent` | foreign key | `parent_id -> categories.id ON DELETE NO ACTION` | Impede remover diretamente uma categoria pai que ainda possua subcategorias, sem quebrar o `ON DELETE CASCADE` de `users`. |
| `CHK_categories_type` | check | `type IN ('INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT', 'INVESTMENT')` | Impede categorias fora dos tipos financeiros suportados pelo domínio atual. |
| `CHK_categories_name_normalized` | check | `name ~ '^[a-z]+(-[a-z]+)*$'` | Garante que o nome canônico esteja normalizado para busca e unicidade. |
| `CHK_categories_display_name_not_empty` | check | `length(btrim(display_name)) > 0` | Impede rótulo vazio ou composto só por espaços. |
| `CHK_categories_color_token_not_empty` | check | `color_token IS NULL OR length(btrim(color_token)) > 0` | Impede token de cor vazio quando informado. |
| `CHK_categories_icon_key_not_empty` | check | `icon_key IS NULL OR length(btrim(icon_key)) > 0` | Impede token de ícone vazio quando informado. |
| `CHK_categories_sort_order` | check | `sort_order >= 0` | Mantém ordem de apresentação como inteiro não negativo. |
| `CHK_categories_archive_state` | check | `(is_archived = false AND archived_at IS NULL) OR (is_archived = true AND archived_at IS NOT NULL)` | Mantém coerência entre estado arquivado e momento de arquivamento. |
| `CHK_categories_parent_not_self` | check | `parent_id IS NULL OR parent_id <> id` | Impede que uma categoria aponte para si mesma como pai. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `UQ_categories_user_type_name_not_archived` | `(user_id, type, parent_id, name) NULLS NOT DISTINCT WHERE is_archived = false`, unique | Garante unicidade de nome canônico entre irmãs ativas no mesmo escopo de pai (incluindo raízes onde `parent_id IS NULL`). |
| `idx_categories_parent_user` | `(parent_id, user_id) WHERE parent_id IS NOT NULL` | Acelera busca de subcategorias por categoria pai (árvore em `GET /categories`, detalhe em `GET /categories/:id`, expansão hierárquica em `GET /transactions`, checagens de filhas, `FK_categories_parent` e trigger `validate_category_hierarchy()`). |
| `idx_categories_user_type_not_archived` | `(user_id, type) WHERE is_archived = false` | Lista categorias não arquivadas por usuário e tipo. |
| `idx_categories_user_not_archived` | `user_id WHERE is_archived = false` | Otimiza a listagem padrão de categorias visíveis/não arquivadas. |

### Relacionamentos

| Relacionamento | Regra | Utilidade |
| --- | --- | --- |
| `categories.user_id -> users.id` | `ON DELETE CASCADE` | Remove categorias quando o usuário é removido. |
| `categories.parent_id -> categories.id` | `ON DELETE NO ACTION` | Impede exclusão direta de categoria pai que ainda possui subcategorias, preservando exclusão em cascata via `users.id` (`ON DELETE CASCADE`). |
| `budgets.category_id -> categories.id` | `ON DELETE NO ACTION` | Impede exclusão direta de categoria que ainda possui orçamentos vinculados, preservando exclusão em cascata via `users.id` (`ON DELETE CASCADE`). |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_categories_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |
| `trg_categories_validate_hierarchy` | `validate_category_hierarchy()` | `BEFORE INSERT OR UPDATE OF parent_id, user_id, type, is_system, is_archived` — garante no banco profundidade máxima de 2 níveis, mesmo `user_id`, mesmo `type`, pai não sistêmico/não técnico, impossibilidade de categoria sistêmica/técnica ter pai, impedimento de alterar `user_id`, `type` ou `is_system` de raiz com filhas e proteção de ciclo de vida pai/filha em `is_archived` (impede arquivar pai com subcategoria ativa e criar/reativar subcategoria ativa sob pai arquivado, com `SELECT ... FOR SHARE` no pai). |
| `trg_categories_validate_budget_integrity` | `validate_category_budget_integrity()` | `BEFORE UPDATE OF user_id, type, is_system, parent_id` — impede alterar `user_id`, `type` (para diferente de `EXPENSE`) ou `is_system` (para `true`) de categoria com orçamentos vinculados e bloqueia mudança de `parent_id` caso a soma das subcategorias sob a nova categoria pai exceda o orçamento da pai em qualquer `year_month` (com lock `FOR UPDATE` no novo pai). |

Mais detalhes de domínio estão em [Categories](../categories/README.md).

## `budgets`

Representa orçamentos mensais (`year_month` no formato `YYYY-MM`) configurados por categoria raiz ou subcategoria gerenciável de despesa (`EXPENSE`).

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador interno do orçamento. |
| `user_id` | `uuid` | `not null` | Dono do orçamento para isolamento multi-tenant. |
| `category_id` | `uuid` | `not null` | Categoria raiz ou subcategoria `EXPENSE` vinculada ao teto mensal. |
| `year_month` | `varchar(7)` | `not null` | Competência civil do orçamento no formato estrito `YYYY-MM` (ano `1000`–`9999`, mês `01`–`12`). |
| `limit_cents` | `bigint` | `not null` | Teto mensal em centavos inteiros estritamente positivo (`> 0`). |
| `created_at` | `timestamptz` | `not null default now()` | Quando o orçamento foi criado. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização do orçamento. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_budgets` | primary key | `id` | Garante identidade única da linha. |
| `FK_budgets_user` | foreign key | `user_id -> users.id ON DELETE CASCADE` | Garante ownership e acompanha exclusão em cascata do usuário. |
| `FK_budgets_category` | foreign key | `category_id -> categories.id ON DELETE NO ACTION` | Bloqueia deleção física direta de categoria com orçamentos (`23503`), preservando `DELETE FROM users` em cascata. |
| `UQ_budgets_user_category_month` | unique | `(user_id, category_id, year_month)` | Garante no máximo um orçamento por usuário, categoria e competência mensal. |
| `CHK_budgets_limit_cents` | check | `limit_cents > 0` | Impede tetos zerados ou negativos no banco. |
| `CHK_budgets_year_month` | check | `year_month ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'` | Impede competências inválidas e bloqueia ano `0000` (que falharia em conversões `::date`). |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `idx_budgets_user_month` | `(user_id, year_month)` | Consulta principal dos orçamentos de um usuário em uma competência (`GET /budgets?yearMonth=...` e cópia mensal). |
| `idx_budgets_category_user_month` | `(category_id, user_id, year_month)` | Cobre a FK `FK_budgets_category` (evita seq scan ao excluir categoria) e acelera validações de lifecycle (`hasBudgets`, merge e triggers). |

### Relacionamentos

| Relacionamento | Regra | Utilidade |
| --- | --- | --- |
| `budgets.user_id -> users.id` | `ON DELETE CASCADE` | Remove orçamentos quando o usuário é excluído. |
| `budgets.category_id -> categories.id` | `ON DELETE NO ACTION` | Impede exclusão direta de categoria com orçamentos mantendo remoção atômica via `users`. |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_budgets_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |
| `trg_budgets_validate_integrity` | `validate_budget_integrity()` | `BEFORE INSERT OR UPDATE OF user_id, category_id, year_month, limit_cents` — aplica lock `FOR UPDATE` determinístico em `categories` (`ORDER BY id ASC`), garante ownership (`category.user_id = NEW.user_id`), elegibilidade (`type = 'EXPENSE'`, `is_system = false`, `is_archived = false`) e a invariante hierárquica `sum(childrenLimits) <= parentLimit` nos dois sentidos. |

### Regras de Integridade

- Um usuário pode orçar apenas a Categoria Pai, apenas Subcategorias, ou ambos simultaneamente no mesmo `year_month`, desde que $\sum \text{limit\_cents}(\text{filhas}) \le \text{limit\_cents}(\text{pai})$ quando a Pai possuir orçamento naquele mês.
- `DELETE` em `budgets` é permitido mesmo quando a categoria vinculada está arquivada (`is_archived = true`), enquanto `INSERT` e `UPDATE` ficam bloqueados pela trigger.

## `transactions`

Representa lançamentos financeiros do usuário. Cada transaction pertence a um usuário, usa uma categoria e impacta uma ou duas accounts dependendo do tipo.

O schema atual sustenta quatro tipos de lançamento:

- `INCOME`: entrada de dinheiro;
- `EXPENSE`: saída de dinheiro;
- `TRANSFER`: movimentação interna entre duas accounts do próprio usuário;
- `ADJUSTMENT`: correção técnica de saldo.

Transactions pendentes não afetam saldo atual. Apenas transactions `EFFECTIVE` e não deletadas entram nos cálculos de saldo corrente.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador da transação. |
| `user_id` | `uuid` | `not null` | Dono da transação. |
| `account_id` | `uuid` | `not null` | Account principal da transaction. Para `TRANSFER`, é a account de origem. |
| `destination_account_id` | `uuid` | `nullable` | Account de destino quando `type = TRANSFER`. Deve ser nula nos demais tipos. |
| `category_id` | `uuid` | `not null` | Categoria usada para classificar a transação. |
| `type` | `varchar(20)` | `not null` | Natureza financeira: `INCOME`, `EXPENSE`, `TRANSFER` ou `ADJUSTMENT`. |
| `status` | `varchar(20)` | `not null` | Estado financeiro: `PENDING` ou `EFFECTIVE`. |
| `amount_cents` | `bigint` | `not null` | Valor absoluto em centavos. Exemplo: R$ 19,20 é salvo como `1920`. |
| `date` | `date` | `not null default CURRENT_DATE` | Data financeira principal usada para histórico, filtros e ordenação. |
| `effective_at` | `timestamptz` | `nullable` | Momento em que a transaction deixou de ser previsão e passou a ser realidade financeira. |
| `description` | `text` | `nullable` | Descrição opcional. Para `ADJUSTMENT`, funciona como motivo obrigatório do ajuste. |
| `direction` | `varchar(20)` | `nullable` | Direção do ajuste: `INCREASE` ou `DECREASE`. Só pode existir quando `type = ADJUSTMENT`. |
| `deleted_at` | `timestamptz` | `nullable` | Soft delete do lançamento. Quando preenchido, a transaction sai de listagens e cálculos comuns. |
| `created_at` | `timestamptz` | `not null default now()` | Quando a transação foi criada. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização da transação. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_transactions` | primary key | `id` | Garante identidade única da transação. |
| `FK_transactions_user` | foreign key | `user_id -> users.id ON DELETE CASCADE` | Garante que a transação pertence a um usuário existente. |
| `FK_transactions_account` | foreign key | `account_id -> accounts.id ON DELETE RESTRICT` | Garante que a account principal exista e impede apagar account com histórico financeiro. |
| `FK_transactions_destination_account` | foreign key | `destination_account_id -> accounts.id ON DELETE RESTRICT` | Garante que a account destino exista em transferências e impede apagar account com histórico de destino. |
| `FK_transactions_category` | foreign key | `category_id -> categories.id ON DELETE NO ACTION` | Impede remover categoria referenciada por transações. |
| `CHK_transactions_type` | check | `type IN ('INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT')` | Impede tipos fora do contrato da V0. |
| `CHK_transactions_status` | check | `status IN ('PENDING', 'EFFECTIVE')` | Impede estados persistidos fora do contrato da V0. |
| `CHK_transactions_amount_cents` | check | `amount_cents > 0` | Impede valores zero ou negativos e mantém amount como valor absoluto. |
| `CHK_transactions_effective_at_status` | check | `PENDING` exige `effective_at IS NULL`; `EFFECTIVE` exige `effective_at IS NOT NULL` | Mantém coerência entre planejamento e realidade financeira. |
| `CHK_transactions_transfer_destination` | check | `TRANSFER` exige `destination_account_id` preenchida e diferente de `account_id`; outros tipos exigem `destination_account_id IS NULL` | Garante transferência composta em uma linha sem destino inválido. |
| `CHK_transactions_direction` | check | `ADJUSTMENT` exige `direction IS NOT NULL AND direction IN ('INCREASE', 'DECREASE')`; outros tipos exigem `direction IS NULL` | Mantém direção exclusiva para ajuste de saldo e impede `NULL` aceito por lógica ternária do PostgreSQL. |
| `CHK_transactions_adjustment_description` | check | `type <> 'ADJUSTMENT' OR (description IS NOT NULL AND length(btrim(description)) > 0)` | Garante motivo/observação em ajustes técnicos e impede `NULL` aceito por lógica ternária do PostgreSQL. |
| `CHK_transactions_transfer_not_deleted` | check | `type <> 'TRANSFER' OR deleted_at IS NULL` | Impede soft delete de transferências na V0; correções devem ser feitas por transferência inversa. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `idx_transactions_user_date_id` | `(user_id, date DESC, id DESC) WHERE deleted_at IS NULL` | Página transactions não deletadas por usuário em ordem cronológica estável. |
| `idx_transactions_user_status_date` | `(user_id, status, date DESC, id DESC) WHERE deleted_at IS NULL` | Lista pendências/efetivadas por usuário sem varrer histórico deletado. |
| `idx_transactions_account_effective` | `(user_id, account_id, date) WHERE deleted_at IS NULL AND status = 'EFFECTIVE'` | Calcula saldo e histórico real da account principal. |
| `idx_transactions_destination_account_effective` | `(user_id, destination_account_id, date) WHERE deleted_at IS NULL AND status = 'EFFECTIVE' AND destination_account_id IS NOT NULL` | Calcula saldo e histórico real quando a account aparece como destino de transferência. |
| `idx_transactions_category_date` | `(user_id, category_id, date DESC) WHERE deleted_at IS NULL` | Alimenta relatórios/listagens por categoria sem incluir transactions deletadas. |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_transactions_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |

Mais detalhes de domínio estão em [Transactions](../transactions/README.md).

## `transaction_attachments`

Representa a associação da galeria entre uma transação financeira e os assets armazenados no Object Storage (bucket privado).

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador único do vínculo na galeria. |
| `transaction_id` | `uuid` | `not null` | Transação à qual o comprovante está associado (`FK ON DELETE CASCADE`). |
| `asset_id` | `uuid` | `not null` | Asset que contém os metadados e localização do arquivo (`FK ON DELETE RESTRICT`). |
| `position` | `smallint` | `not null` | Ordem visual do comprovante na galeria da transação (0 a 2). |
| `created_at` | `timestamptz` | `not null default now()` | Criação da associação. |
| `updated_at` | `timestamptz` | `not null default now()` | Atualização da associação ou reordenação. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_transaction_attachments` | primary key | `id` | Garante identidade única do anexo. |
| `FK_transaction_attachments_transaction` | foreign key | `transaction_id -> transactions.id ON DELETE CASCADE` | Remove a associação da galeria se a transação for fisicamente expurgada. |
| `FK_transaction_attachments_asset` | foreign key | `asset_id -> assets.id ON DELETE RESTRICT` | Impede exclusão física do asset enquanto estiver referenciado. |
| `UQ_transaction_attachments_transaction_asset` | unique | `(transaction_id, asset_id)` | Impede vincular o mesmo asset duas vezes à mesma transação. |
| `UQ_transaction_attachments_transaction_position` | unique | `(transaction_id, position) DEFERRABLE INITIALLY DEFERRED` | Impede colisões de ordem na galeria, permite troca atômica de posições e provê o índice B-tree usado para leitura ordenada por `(transaction_id, position)`. |
| `CHK_transaction_attachments_position` | check | `position >= 0 AND position <= 2` | Limita a galeria a até 3 anexos por transação. |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_transaction_attachments_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente. |

## `fiscal_notes`

Representa os dados fiscais estruturados e sanitizados (sem HTML bruto e sem dados do bloco `Consumidor`) de uma NFC-e vinculada a uma `Transaction` do tipo `EXPENSE`.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador único da nota fiscal. |
| `user_id` | `uuid` | `not null` | Proprietário da nota para isolamento multi-tenant. |
| `transaction_id` | `uuid` | `not null` | Despesa (`EXPENSE`) à qual a nota está vinculada. |
| `access_key` | `char(44)` | `not null` | Chave de acesso numérica de 44 dígitos da NFC-e. |
| `source_uf` | `char(2)` | `not null` | Código IBGE numérico da UF emissora (ex.: `23` para CE). |
| `number` | `varchar(20)` | `not null` | Número da NFC-e. |
| `series` | `varchar(10)` | `not null` | Série da NFC-e. |
| `issued_at` | `timestamptz` | `not null` | Instante exato da emissão em UTC. |
| `protocol` | `varchar(64)` | `nullable` | Protocolo de autorização da SEFAZ. |
| `issuer_name` | `varchar(255)` | `not null` | Razão social ou nome do estabelecimento emissor. |
| `issuer_cnpj` | `char(14)` | `not null` | CNPJ do estabelecimento emissor (14 dígitos). |
| `issuer_address` | `text` | `nullable` | Endereço textual do estabelecimento emissor. |
| `gross_amount_cents` | `bigint` | `not null` | Valor bruto total em centavos. |
| `discount_amount_cents` | `bigint` | `not null default 0` | Valor total de descontos em centavos. |
| `payable_amount_cents` | `bigint` | `not null` | Valor líquido a pagar em centavos. |
| `tax_amount_cents` | `bigint` | `not null default 0` | Valor aproximado de tributos em centavos. |
| `change_amount_cents` | `bigint` | `nullable` | Valor do troco em centavos (`null` quando ausente ou `NaN` na SEFAZ). |
| `xml_version` | `varchar(16)` | `nullable` | Versão do leiaute XML reportada na nota. |
| `xslt_version` | `varchar(16)` | `nullable` | Versão XSLT reportada na nota. |
| `parser_version` | `varchar(32)` | `not null` | Versão do parser responsável pela extração (ex.: `sefaz-ce-html-v1`). |
| `created_at` | `timestamptz` | `not null default now()` | Criação do registro. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização do registro. |
| `deleted_at` | `timestamptz` | `nullable` | Soft delete independente ou sincronizado com a exclusão da transação. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_fiscal_notes` | primary key | `id` | Garante identidade única da nota fiscal. |
| `FK_fiscal_notes_user` | foreign key | `user_id -> users.id ON DELETE RESTRICT` | Garante ownership e impede exclusão física do usuário com notas. |
| `FK_fiscal_notes_transaction` | foreign key | `transaction_id -> transactions.id ON DELETE RESTRICT` | Garante integridade referencial com a transação associada. |
| `CHK_fiscal_notes_access_key_digits` | check | `access_key ~ '^[0-9]{44}$'` | Impõe exatamente 44 dígitos numéricos na chave de acesso. |
| `CHK_fiscal_notes_source_uf_digits` | check | `source_uf ~ '^[0-9]{2}$'` | Impõe código IBGE numérico de 2 dígitos para a UF. |
| `CHK_fiscal_notes_issuer_cnpj_digits` | check | `issuer_cnpj ~ '^[0-9]{14}$'` | Impõe CNPJ numérico de 14 dígitos. |
| `CHK_fiscal_notes_gross_amount_cents` | check | `gross_amount_cents >= 0` | Impede valor bruto negativo. |
| `CHK_fiscal_notes_discount_amount_cents` | check | `discount_amount_cents >= 0` | Impede desconto negativo. |
| `CHK_fiscal_notes_payable_amount_cents` | check | `payable_amount_cents >= 0` | Impede valor a pagar negativo. |
| `CHK_fiscal_notes_tax_amount_cents` | check | `tax_amount_cents >= 0` | Impede valor de tributos negativo. |
| `CHK_fiscal_notes_change_amount_cents` | check | `change_amount_cents IS NULL OR change_amount_cents >= 0` | Impede troco negativo mantendo nulabilidade. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `UQ_fiscal_notes_user_access_key_active` | `(user_id, access_key) WHERE deleted_at IS NULL`, unique | Impede importação duplicada da mesma chave pelo mesmo usuário enquanto ativa, liberando reimportação após soft delete e mantendo multi-tenancy entre usuários. |
| `UQ_fiscal_notes_transaction_active` | `transaction_id WHERE deleted_at IS NULL`, unique | Garante no máximo uma nota fiscal ativa por transação. |
| `idx_fiscal_notes_user_id` | `user_id` | Cobre a FK `FK_fiscal_notes_user` (`ON DELETE RESTRICT`) incluindo notas soft-deletadas e consultas por usuário. |
| `idx_fiscal_notes_user_issued_at_active` | `(user_id, issued_at DESC) WHERE deleted_at IS NULL` | Otimiza listagens paginadas ativas ordenadas por `issued_at DESC` e filtros por intervalo de datas de emissão. |
| `idx_fiscal_notes_transaction_id` | `transaction_id` | Cobre lookups de FK e consultas por transação (incluindo histórico). |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_fiscal_notes_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |

Mais detalhes de domínio estão em [Fiscal Notes](../fiscal-notes/README.md).

## `fiscal_note_items`

Representa os itens individuais extraídos de uma `fiscal_notes`, preservando a ordem original do cupom e precisão fracionária para quantidades e preços unitários.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador único do item. |
| `fiscal_note_id` | `uuid` | `not null` | Nota fiscal proprietária do item. |
| `position` | `integer` | `not null` | Ordem sequencial do item na nota (iniciando em `1`). |
| `raw_description` | `varchar(500)` | `not null` | Descrição original do produto/serviço no cupom. |
| `store_code` | `varchar(64)` | `nullable` | Código interno do produto no estabelecimento. |
| `unit` | `varchar(20)` | `not null` | Unidade comercial (`UN`, `KG`, `LT`, etc.). |
| `quantity` | `numeric(12, 4)` | `not null` | Quantidade adquirida (suporta pesagem/fracionamento até 4 casas decimais). |
| `unit_price` | `numeric(12, 4)` | `not null` | Valor unitário comercial do item. |
| `total_price_cents` | `bigint` | `not null` | Valor total do item em centavos. |
| `created_at` | `timestamptz` | `not null default now()` | Criação do registro. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_fiscal_note_items` | primary key | `id` | Garante identidade única do item. |
| `FK_fiscal_note_items_fiscal_note` | foreign key | `fiscal_note_id -> fiscal_notes.id ON DELETE CASCADE` | Remove itens se a nota pai for expurgada fisicamente. |
| `UQ_fiscal_note_items_fiscal_note_position` | unique | `(fiscal_note_id, position)` | Garante ordenação única por nota e indexa buscas por `(fiscal_note_id, position)`. |
| `CHK_fiscal_note_items_position` | check | `position >= 1` | Garante posição 1-based positiva. |
| `CHK_fiscal_note_items_quantity` | check | `quantity > 0` | Exige quantidade estritamente positiva. |
| `CHK_fiscal_note_items_unit_price` | check | `unit_price >= 0` | Impede preço unitário negativo. |
| `CHK_fiscal_note_items_total_price_cents` | check | `total_price_cents >= 0` | Impede total do item negativo. |

## `fiscal_note_payments`

Representa os meios de pagamento declarados na `fiscal_notes`.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador único do pagamento. |
| `fiscal_note_id` | `uuid` | `not null` | Nota fiscal proprietária do pagamento. |
| `position` | `integer` | `not null` | Ordem sequencial do meio de pagamento na nota (iniciando em `1`). |
| `method_label` | `varchar(120)` | `not null` | Rótulo do meio de pagamento (ex.: `Cartão de Débito`, `PIX`, `Dinheiro`). |
| `amount_cents` | `bigint` | `not null` | Valor pago nesse meio em centavos. |
| `created_at` | `timestamptz` | `not null default now()` | Criação do registro. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_fiscal_note_payments` | primary key | `id` | Garante identidade única do pagamento. |
| `FK_fiscal_note_payments_fiscal_note` | foreign key | `fiscal_note_id -> fiscal_notes.id ON DELETE CASCADE` | Remove pagamentos se a nota pai for expurgada fisicamente. |
| `UQ_fiscal_note_payments_fiscal_note_position` | unique | `(fiscal_note_id, position)` | Garante ordenação única por nota e indexa buscas por `(fiscal_note_id, position)`. |
| `CHK_fiscal_note_payments_position` | check | `position >= 1` | Garante posição 1-based positiva. |
| `CHK_fiscal_note_payments_amount_cents` | check | `amount_cents >= 0` | Impede valor pago negativo. |

## `assets`

Representa o registro relacional dos objetos armazenados no Object Storage. Os bytes ficam no R2; esta tabela controla propriedade, finalidade, localização e ciclo de vida.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identidade do asset e componente estável da storage key. |
| `user_id` | `uuid` | `not null` | Proprietário do objeto para isolamento multi-tenant e autorização. |
| `purpose` | `varchar(50)` | `not null` | Finalidade estável do produto (`USER_AVATAR` ou `TRANSACTION_ATTACHMENT`). |
| `status` | `varchar(30)` | `not null default 'PENDING_UPLOAD'` | Estado operacional do objeto: `PENDING_UPLOAD`, `READY`, `DELETE_PENDING`, `DELETED` ou `FAILED`. |
| `bucket` | `varchar(63)` | `not null` | Nome do bucket definido pela configuração do backend. Não faz parte da storage key. |
| `storage_key` | `varchar(1024)` | `not null` | Caminho relativo e único do objeto dentro do bucket. |
| `content_type` | `varchar(255)` | `nullable` | MIME type confirmado depois da validação e processamento. |
| `size_bytes` | `bigint` | `nullable` | Tamanho final do objeto armazenado, em bytes. |
| `checksum` | `varchar(64)` | `nullable` | SHA-256 hexadecimal minúsculo calculado sobre o arquivo final. |
| `metadata` | `jsonb` | `not null default '{}'` | Propriedades técnicas, como largura, altura e formato, sem regra de negócio. |
| `failure_code` | `varchar(100)` | `nullable` | Código operacional estável de falha; não contém HTTP status nem erro bruto do SDK. |
| `ready_at` | `timestamptz` | `nullable` | Momento em que o upload foi confirmado e o asset ficou disponível. |
| `deleted_at` | `timestamptz` | `nullable` | Momento em que a remoção física foi confirmada. |
| `created_at` | `timestamptz` | `not null default now()` | Quando o registro foi reservado. |
| `updated_at` | `timestamptz` | `not null default now()` | Última transição ou atualização operacional. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_assets` | primary key | `id` | Garante identidade única do asset. |
| `FK_assets_user` | foreign key | `user_id -> users.id ON DELETE RESTRICT` | Preserva metadata necessária à limpeza do R2 antes da exclusão do usuário. |
| `CHK_assets_purpose` | check | `purpose IN ('USER_AVATAR', 'TRANSACTION_ATTACHMENT')` | Impede finalidades arbitrárias ou desconhecidas. |
| `CHK_assets_status` | check | status dentro do ciclo definido | Impede estados operacionais não reconhecidos. |
| `CHK_assets_bucket_not_empty` | check | bucket não vazio | Evita localização incompleta. |
| `CHK_assets_storage_key` | check | key não vazia e sem `/` inicial | Mantém a key relativa ao bucket. |
| `CHK_assets_size_bytes` | check | tamanho nulo ou não negativo | Impede tamanhos inválidos. |
| `CHK_assets_checksum` | check | SHA-256 hexadecimal minúsculo ou nulo | Garante formato consistente para integridade. |
| `CHK_assets_metadata` | check | JSONB deve ser objeto | Evita arrays e escalares no metadata técnico. |
| `CHK_assets_ready_state` | check | `READY` exige `ready_at` | Mantém coerência do upload confirmado. |
| `CHK_assets_deleted_state` | check | somente `DELETED` possui `deleted_at` | Mantém coerência da remoção física. |
| `CHK_assets_failure_state` | check | somente `FAILED` possui `failure_code` | Mantém coerência do diagnóstico operacional. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `UQ_assets_bucket_storage_key` | `(bucket, storage_key)`, unique | Garante que uma localização física represente somente um asset. |
| `idx_assets_user_purpose_status` | `(user_id, purpose, status)` | Busca os assets de um usuário por finalidade e estado. |
| `idx_assets_status_updated_at` | `(status, updated_at) WHERE status IN ('PENDING_UPLOAD', 'DELETE_PENDING', 'FAILED')` | Alimenta reconciliação e limpeza sem varrer assets saudáveis. |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_assets_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em transições persistidas. |

Mais detalhes de domínio estão em [Assets](../assets/README.md).

## `email_messages`

Representa uma intenção idempotente de envio de e-mail transacional. A tabela guarda o estado atual da mensagem, a referência lógica versionada, os parâmetros validados e o diagnóstico da última falha, mas não funciona como log detalhado de tentativas.

Os fluxos atuais usam a tabela para boas-vindas e verificação de e-mail. A execução assíncrona fica na fila BullMQ `notifications.email`, e o `jobId` é derivado de `email_messages.id`, mas não é persistido.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador interno da intenção de e-mail. Também é usado para derivar o job id da fila. |
| `type` | `varchar(50)` | `not null` | Tipo lógico do e-mail: `WELCOME` ou `EMAIL_VERIFICATION`. |
| `recipient_email` | `varchar(320)` | `not null` | Endereço de destino usado pelo provider de e-mail. |
| `recipient_name` | `varchar(120)` | `nullable` | Nome exibível do destinatário quando disponível. |
| `provider` | `varchar(50)` | `nullable` | Provider que efetivamente aceitou o envio; permanece nulo enquanto existe apenas a intenção. |
| `template_key` | `varchar(100)` | `not null` | Chave interna documentada do template, como `welcome-email`. |
| `template_version` | `integer` | `not null` | Versão positiva e imutável do contrato aplicado à intenção. |
| `template_params` | `jsonb` | `not null default '{}'::jsonb` | Parâmetros enviados ao template. Deve ser objeto JSON. Parâmetros sensíveis do template (`email-verification:v1` → `verification_url`) são persistidos como string-envelope `enc:v1:<keyId>:<iv>:<tag>:<ciphertext>` (AES-256-GCM, base64url) quando a escrita cifrada está habilitada, ou em claro enquanto o shim `DB-COMPAT-005` estiver ativo com a flag desligada, e são removidos da chave ao entrar em estado terminal. |
| `idempotency_key` | `varchar(255)` | `not null` | Chave de negócio que impede duplicidade lógica. Para welcome: `email:welcome:user:<userId>`. |
| `status` | `varchar(30)` | `not null default 'PENDING'` | Estado operacional: `PENDING`, `PROCESSING`, `SENT`, `FAILED_RETRYABLE`, `FAILED_PERMANENT` ou `CANCELED`. |
| `provider_message_id` | `varchar(255)` | `nullable` | Identificador retornado pelo provider quando o envio é aceito. |
| `attempts_count` | `integer` | `not null default 0` | Quantidade de tentativas registradas pela aplicação. |
| `last_error_code` | `varchar(100)` | `nullable` | Código estável do último erro de envio. |
| `last_error_message` | `text` | `nullable` | Mensagem sanitizada do último erro de envio. |
| `processing_at` | `timestamptz` | `nullable` | Momento em que o worker iniciou o processamento atual ou mais recente. |
| `sent_at` | `timestamptz` | `nullable` | Momento em que o provider aceitou o envio. |
| `failed_at` | `timestamptz` | `nullable` | Momento da última falha registrada. |
| `deliver_before` | `timestamptz` | `nullable` | Último instante em que uma tentativa ainda pode começar de forma útil; `null` representa mensagem sem prazo funcional. |
| `created_at` | `timestamptz` | `not null default now()` | Quando a intenção foi criada. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização da intenção. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_email_messages_id` | primary key | `id` | Garante identidade única da intenção de e-mail. |
| `CHK_email_messages_status` | check | `status IN ('PENDING', 'PROCESSING', 'SENT', 'FAILED_RETRYABLE', 'FAILED_PERMANENT', 'CANCELED')` | Impede estados fora do ciclo operacional de notifications. |
| `CHK_email_messages_attempts_count` | check | `attempts_count >= 0` | Impede contador de tentativas negativo. |
| `CHK_email_messages_template_params_object` | check | `jsonb_typeof(template_params) = 'object'` | Garante que os parâmetros de template sejam sempre objeto JSON. |
| `CHK_email_messages_template_version` | check | `template_version >= 1` | Impede referências a versões inválidas. |
| `CHK_email_messages_deliver_before` | check | `deliver_before IS NULL OR deliver_before > created_at` | Impede uma intenção nascer com prazo de entrega já atingido. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `UQ_email_messages_idempotency_key` | `idempotency_key`, unique | Impede duplicidade lógica de uma intenção de e-mail. |
| `idx_email_messages_status_created_at` | `(status, created_at)` | Lista intenções por estado operacional e idade. |
| `idx_email_messages_recipient_email_created_at` | `(recipient_email, created_at)` | Ajuda diagnóstico por destinatário. |
| `idx_email_messages_type_created_at` | `(type, created_at)` | Ajuda diagnóstico e relatórios operacionais por tipo de e-mail. |

### Relacionamentos

| Relacionamento | Regra | Utilidade |
| --- | --- | --- |
| Nenhum FK no v1 | A intenção usa `idempotency_key` e dados necessários ao envio. | Evita acoplar o histórico operacional de envio ao ciclo de vida físico do usuário. |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_email_messages_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |

### Observações

- `idempotency_key` pode usar `:` porque é uma chave de aplicação/banco, não um `jobId` BullMQ.
- A tabela não possui `job_id` nem `bullmq_job_id`; o job id é reconstruído como `email-message-<emailMessage.id>`.
- A tabela não substitui `email_delivery_attempts`. Um log detalhado de tentativas deve ser criado em spec futura, se necessário.
- Esta tabela contém e-mail de destinatário e parâmetros de template. Não exponha esses dados em endpoint de usuário sem uma spec que modele ownership, autorização e retenção.
- IDs externos de template são resolvidos pelo adapter e não são persistidos.
- Intenções de verificação usam `deliver_before = challenge.expires_at - 5 minutos`; o worker cancela a mensagem antes do provider quando o prazo é atingido.
- `email-verification:v1` guarda `verification_url` (link com o token de uso único) em `template_params`. O valor é sempre gravado como envelope `enc:v1:<keyId>:<iv>:<tag>:<ciphertext>`; o AAD é `<template_key>:<template_version>:<nome do parâmetro>`, de modo que o envelope não é reaproveitável em outro campo ou template. Valores legados em claro só existem em mensagens criadas antes da cifragem sempre ativa (ou por uma API anterior durante a sobreposição de deploy) e são aceitos pelo worker (dual-read, `DB-COMPAT-005`). A coluna e o schema permanecem `jsonb`; muda apenas o formato do valor dentro do objeto.
- Ao entrar em `SENT`, `FAILED_PERMANENT` ou `CANCELED`, a aplicação remove os parâmetros sensíveis de `template_params` na mesma escrita da transição. A migration de dados `1789500000000-ScrubTerminalEmailMessageVerificationUrl` (R1) removeu `verification_url` das linhas terminais existentes (`UPDATE ... SET template_params = template_params - 'verification_url' WHERE status IN ('SENT','FAILED_PERMANENT','CANCELED') AND template_params ? 'verification_url'`); não altera schema, tem `down` no-op (dado descartado por segurança), atualiza `updated_at` das linhas tocadas via `trg_email_messages_updated_at` e não toca mensagens não terminais.
- Falha ao decifrar (chave ausente, `keyId` desconhecido, envelope adulterado) encerra a mensagem em `FAILED_PERMANENT` com `last_error_code = 'EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED'`; `last_error_message` nunca contém o valor nem o envelope.

Mais detalhes de domínio estão em [Notifications](../notifications/README.md) e no catálogo de [templates de e-mail](../notifications/email-templates/README.md).

## `outbox_messages`

Representa a fila transacional do padrão outbox. Cada linha é um evento de domínio salvo junto com a transação de negócio.

### Colunas

| Coluna | Tipo | Nulo/default | Responsabilidade |
| --- | --- | --- | --- |
| `id` | `uuid` | `default gen_random_uuid()` | Identificador da mensagem de outbox. |
| `event_name` | `varchar(255)` | `not null` | Nome do evento, como `user.created`. |
| `event_version` | `integer` | `not null default 1` | Versão do contrato do evento. |
| `aggregate_type` | `varchar(100)` | `not null` | Tipo do aggregate que originou o evento, como `User` ou `Account`. |
| `aggregate_id` | `uuid` | `not null` | Identificador do aggregate que originou o evento. |
| `deduplication_key` | `varchar(255)` | `nullable` | Chave opcional para evitar duplicação lógica de evento. |
| `payload` | `jsonb` | `not null` | Dados necessários para reconstruir/publicar o evento. |
| `metadata` | `jsonb` | `not null default '{}'::jsonb` | Dados técnicos como correlation id, causation id e request id. |
| `status` | `varchar(30)` | `not null default 'PENDING'` | Estado operacional da mensagem: `PENDING`, `PROCESSING`, `PUBLISHED`, `FAILED` ou `DEAD`. |
| `attempts` | `integer` | `not null default 0` | Quantidade de tentativas de publicação. |
| `max_attempts` | `integer` | `not null default 10` | Limite de tentativas antes de mover para `DEAD`. |
| `next_retry_at` | `timestamptz` | `nullable` | Próximo momento em que a mensagem pode ser reprocessada. |
| `locked_by` | `varchar(100)` | `nullable` | Worker/processo que pegou a mensagem para processamento. |
| `locked_until` | `timestamptz` | `nullable` | Expiração do lock para recuperar mensagens presas. |
| `last_error` | `text` | `nullable` | Último erro de publicação/processamento. |
| `occurred_at` | `timestamptz` | `not null` | Momento em que o evento de domínio ocorreu. |
| `published_at` | `timestamptz` | `nullable` | Momento em que a mensagem foi publicada com sucesso. |
| `created_at` | `timestamptz` | `not null default now()` | Quando a mensagem foi gravada na outbox. |
| `updated_at` | `timestamptz` | `not null default now()` | Última atualização operacional da mensagem. |

### Constraints

| Nome | Tipo | Regra | Utilidade |
| --- | --- | --- | --- |
| `PK_outbox_messages` | primary key | `id` | Garante identidade única da mensagem. |
| `CHK_outbox_messages_status` | check | `status IN ('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED', 'DEAD')` | Impede estados fora do ciclo operacional da outbox. |
| `CHK_outbox_messages_attempts` | check | `attempts >= 0 AND max_attempts > 0 AND attempts <= max_attempts` | Evita tentativas negativas e garante limite válido. |
| `CHK_outbox_messages_event_version` | check | `event_version > 0` | Garante versionamento positivo do contrato do evento. |

### Índices

| Nome | Colunas/filtro | Utilidade |
| --- | --- | --- |
| `UQ_outbox_messages_deduplication_key` | `deduplication_key WHERE deduplication_key IS NOT NULL`, unique | Impede duplicação lógica de eventos idempotentes, como `user.created:<userId>`. |
| `idx_outbox_messages_ready` | `(status, next_retry_at, occurred_at) WHERE status IN ('PENDING', 'FAILED')` | Busca eficiente das mensagens prontas para processamento. |
| `idx_outbox_messages_expired_locks` | `locked_until WHERE status = 'PROCESSING'` | Permite recuperar mensagens presas por worker morto ou timeout. |
| `idx_outbox_messages_aggregate` | `(aggregate_type, aggregate_id, occurred_at)` | Rastreia todos os eventos emitidos por um aggregate. |

### Triggers

| Nome | Função | Utilidade |
| --- | --- | --- |
| `trg_outbox_messages_updated_at` | `set_updated_at()` | Atualiza `updated_at` automaticamente em updates. |

## Objetos Auxiliares

### `set_updated_at()`

Função PostgreSQL criada pela migration inicial.

Responsabilidade:

- Atualizar `NEW.updated_at = NOW()` antes de cada update.
- Padronizar atualização automática de timestamps nas tabelas do app.

Usada por:

- `trg_users_updated_at`
- `trg_auth_providers_updated_at`
- `trg_account_templates_updated_at`
- `trg_accounts_updated_at`
- `trg_categories_updated_at`
- `trg_budgets_updated_at`
- `trg_transactions_updated_at`
- `trg_transaction_attachments_updated_at`
- `trg_fiscal_notes_updated_at`
- `trg_assets_updated_at`
- `trg_email_messages_updated_at`
- `trg_outbox_messages_updated_at`

### `validate_category_hierarchy()`

Função PL/pgSQL criada pela migration `1789200000000-AddCategorySubcategories.ts` para garantir integridade da hierarquia de categorias em 2 níveis e proteção de ciclo de vida pai/filha diretamente no PostgreSQL.

Responsabilidade:

- Quando `NEW.parent_id IS NOT NULL`: impedir que categoria sistêmica (`is_system = true`) ou técnica (`type IN ('TRANSFER', 'ADJUSTMENT')`) tenha pai; bloquear o registro pai com `SELECT ... FOR SHARE`; validar que o pai existe, pertence ao mesmo `user_id`, possui o mesmo `type`, não é sistêmico nem técnico e é raiz (`parent_id IS NULL`); impedir criar ou reativar subcategoria ativa (`NEW.is_archived = false`) sob pai arquivado (`v_parent.is_archived = true`); e, em `UPDATE`, impedir rebaixar uma raiz que já possua subcategorias.
- Em `UPDATE` que altere `user_id`, `type` ou `is_system`: impedir a alteração quando a categoria já possuir subcategorias vinculadas (`parent_id = NEW.id`).
- Em `UPDATE` que altere `is_archived` de `false` para `true` (`NEW.is_archived = true AND OLD.is_archived IS DISTINCT FROM NEW.is_archived`): impedir o arquivamento caso existam subcategorias ativas vinculadas (`parent_id = NEW.id AND is_archived = false`).

> **Nota explícita de arquitetura (regra de negócio no banco):** as travas de `is_archived` acima levam **intencionalmente** uma invariante de ciclo de vida/negócio para o PostgreSQL, atuando como defense-in-depth (contra SQL direto) e garantindo compatibilidade N/N+1 durante janelas de rollback para o código legado `N` (cujo `ArchiveCategoryUseCase` não conhece subcategorias e poderia arquivar uma categoria pai deixando filhas ativas órfãs). Futuras evoluções nas regras de arquivamento de `categories` devem manter a camada de aplicação e `validate_category_hierarchy()` sincronizadas.

Usada por:

- `trg_categories_validate_hierarchy` (`BEFORE INSERT OR UPDATE OF parent_id, user_id, type, is_system, is_archived ON categories FOR EACH ROW`)

### `validate_budget_integrity()`

Função PL/pgSQL criada pela migration `1789300000000-AddUserTimezoneAndBudgets.ts` para garantir no PostgreSQL elegibilidade, isolamento multi-tenant, serialização determinística de concorrência e invariante hierárquica dos orçamentos mensais.

Responsabilidade:

- Localizar a categoria alvo (`NEW.category_id`) e adquirir locks `SELECT ... FOR UPDATE` em `categories` (categoria + `parent_id`, quando subcategoria) em ordem crescente de `id` (`ORDER BY id ASC`), prevenindo *write-skew* sob `READ COMMITTED` e deadlocks por inversão de lock (revalidando caso `parent_id` mude concorrentemente antes do lock).
- Exigir que a categoria pertença ao mesmo `user_id` (`v_category.user_id = NEW.user_id`), seja de despesa gerenciável (`type = 'EXPENSE'` e `is_system = false`) e esteja ativa (`is_archived = false`).
- Quando categoria raiz (`parent_id IS NULL`): validar que `NEW.limit_cents >= SUM(limit_cents)` das subcategorias já orçadas no mesmo `(user_id, year_month)`.
- Quando subcategoria (`parent_id IS NOT NULL`): se a Categoria Pai possuir orçamento no mesmo `(user_id, year_month)`, validar que `SUM(irmãs) + NEW.limit_cents <= parent.limit_cents`.

Usada por:

- `trg_budgets_validate_integrity` (`BEFORE INSERT OR UPDATE OF user_id, category_id, year_month, limit_cents ON budgets FOR EACH ROW`)

### `validate_category_budget_integrity()`

Função PL/pgSQL criada pela migration `1789300000000-AddUserTimezoneAndBudgets.ts` para impedir que alterações estruturais em `categories` violem orçamentos já persistidos.

Responsabilidade:

- Quando `UPDATE` em `categories` alterar `user_id`, `type` ou `is_system`: bloquear a alteração caso existam linhas em `budgets` vinculadas à categoria (`category_id = NEW.id`) e a mudança altere `user_id`, troque `type` para algo diferente de `'EXPENSE'` ou torne `is_system = true`.
- Quando `UPDATE` em `categories` definir ou alterar `parent_id` (`NEW.parent_id IS NOT NULL AND NEW.parent_id IS DISTINCT FROM OLD.parent_id`): travar `NEW.parent_id` com `SELECT ... FOR UPDATE` e verificar se, em algum `year_month` em que a categoria movida e o novo pai possuam orçamento, a soma projetada das subcategorias ultrapassaria `b_parent.limit_cents`.

Usada por:

- `trg_categories_validate_budget_integrity` (`BEFORE UPDATE OF user_id, type, is_system, parent_id ON categories FOR EACH ROW`)

### `accounts_account_type_enum`

Enum PostgreSQL criado para `accounts.account_type`.

Valores:

- `CASH`
- `BANK`
- `CREDIT_CARD`
- `INVESTMENT`

Utilidade:

- Levar parte da regra de tipos de account para o banco.
- Reduzir risco de dados fora do contrato em imports, scripts ou bugs de aplicação.

## Pontos de Atenção

- `users.user_name` tem nome de unique diferente entre entidade (`UQ_user_name`) e migration histórica (`UQ_074a1f262efaca6aba16f7ed920`). Isso não muda a regra, mas pode aparecer em futuras gerações de migration.
- `auth_providers.provider` não tem `CHECK` no banco; a aplicação controla os valores.
- `auth_providers.password_hash` não tem `CHECK` condicional por provider; a aplicação controla se `EMAIL` exige senha e OAuth não permite senha.
- `transactions` usa `amount_cents` como `bigint`; a aplicação deve converter entrada/saída monetária sem usar `number` para cálculo financeiro.
- O banco protege coerência interna da linha de transaction, mas compatibilidade semântica entre `transaction.type` e `categories.type` ainda deve ser validada na aplicação.
- O banco protege FKs simples para account/category; ownership multi-tenant entre `transactions.user_id`, accounts e categories ainda deve ser validado na aplicação.
- `email_messages` é tabela operacional de envio. Ela não deve ser tratada como recurso multi-tenant de usuário sem uma spec futura que adicione ownership explícito ou defina uma política de exposição segura.
- `trg_categories_validate_hierarchy` (`validate_category_hierarchy()`) concentra **propositalmente** regras de hierarquia e ciclo de vida de arquivamento pai/filha (`is_archived`) no PostgreSQL (além da camada de aplicação), para defense-in-depth e proteção em rollbacks N/N+1. Qualquer alteração futura nas regras de negócio de hierarquia ou arquivamento de `categories` exige revisão conjunta dessa trigger.
- `trg_budgets_validate_integrity` (`validate_budget_integrity()`) e `trg_categories_validate_budget_integrity` (`validate_category_budget_integrity()`) concentram **propositalmente** a invariante `sum(childrenLimits) <= parentLimit` e as restrições de elegibilidade/ownership de orçamento (`type = 'EXPENSE'`, `is_system = false`, `is_archived = false`, mesmo `user_id`) como defense-in-depth no PostgreSQL, utilizando locks `FOR UPDATE` em `ORDER BY id ASC`. Qualquer evolução futura nas regras de hierarquia ou elegibilidade de `budgets` exige revisão conjunta da camada de aplicação e dessas triggers.
- `users.timezone` usa uma constraint sintática genérica (`CHK_users_timezone_format`) no PostgreSQL enquanto o catálogo oficial de fusos suportados (`SUPPORTED_USER_TIMEZONES`) permanece sob governança exclusiva do backend, evitando migrations a cada novo fuso adicionado. Essa constraint foi criada como `NOT VALID` na migration `1789300000000-AddUserTimezoneAndBudgets.ts` (operação O(1) metadata-only que protege imediatamente todos os novos `INSERT`/`UPDATE` sem reter lock `ACCESS EXCLUSIVE` durante scan em `users`), com validação posterior (`ALTER TABLE "users" VALIDATE CONSTRAINT "CHK_users_timezone_format"` sob `SHARE UPDATE EXCLUSIVE`) rastreada em `DB-COMPAT-004` em `docs/architecture/compatibility.md`.
