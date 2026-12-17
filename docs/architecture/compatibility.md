---
area: architecture
type: compatibility-register
status: current
last_reviewed: 2026-12-17
related:
  - ../database/schema.md
  - ../database/migration-rollout.md
  - ../platform/ci-cd/README.md
  - ../specs/notifications/email-params-encryption/specs/design.md
  - ../specs/auth/session-limit/specs/design.md
  - ../specs/auth/jwt-secrets-and-token-type/specs/design.md
  - ../specs/platform/runtime-image-hardening/specs/design.md
---

# Compatibilidade De Migrations

O padrão arquitetural de evolução está em
[`docs/database/migration-rollout.md`](../database/migration-rollout.md). Este
documento é o registro vinculante das compatibilidades temporárias de banco.
Ele não descreve apenas o schema atual: registra quais versões de código ainda
precisam funcionar durante deploy e rollback, por que um shim existe e exatamente
quando e como ele pode ser removido.

O deploy executa migrations antes de ativar API e worker e não reverte migrations
automaticamente durante rollback. Portanto, toda migration deve considerar duas
imagens:

- **code N**: imagem ativa imediatamente antes do deploy e ainda elegível para
  rollback;
- **code N+1**: imagem que será ativada depois da migration.

## Modelo Expand -> Migrate -> Contract

1. **Expand:** adicionar schema e mecanismos temporários de modo que code N
   continue funcionando depois da migration. Exemplos: coluna nullable, default
   compatível, dual-read, dual-write ou constraint inicialmente permissiva.
2. **Migrate:** publicar code N+1, preencher/normalizar dados e observar o uso do
   novo formato enquanto a compatibilidade permanece ativa.
3. **Contract:** em release posterior, remover o shim ou apertar a invariante
   somente depois que code N sair da janela de rollback e o critério registrado
   neste documento estiver comprovado.

DROP, RENAME, `NOT NULL`, alterações de enum/check constraint, mudanças de formato
persistido e novas obrigatoriedades nunca devem ser tratadas como uma troca
atômica de schema e imagem.

## Matriz Obrigatória

Toda migration nova ou alterada deve responder na spec e no review:

| Pergunta                               | Resposta exigida                 |
| -------------------------------------- | -------------------------------- |
| Code N funciona antes da migration?    | baseline                         |
| Code N funciona depois da migration?   | sim para rollback                |
| Code N+1 funciona antes da migration?  | sim ou ordem de deploy explícita |
| Code N+1 funciona depois da migration? | sim                              |

Qualquer resposta `não` exige fases separadas, ordem de rollout documentada e um
mecanismo que preserve rollback. Não é permitido remover o mecanismo na mesma
release em que ele foi introduzido.

## Contratos Registrados

| ID              | Compatibilidade                                                                              | Introduzida em        | Remoção / Próxima fase                                                                  | Estado      |
| --------------- | -------------------------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------- | ----------- |
| `DB-COMPAT-001` | default de `email_verification_challenges.origin` para code N (`v0.1.3`)                     | `v0.2.0` (PR #85)     | Aposentada na `v0.3.0` (`1789100000000-ContractEmailVerificationOriginDefault`)         | `RETIRED`   |
| `DB-COMPAT-002` | colunas físicas `accounts.color`/`icon` `nullable` para rollback da `v0.2.0` (Fase 1 na `v0.3.0`; Fase 2 na `v0.4.0`) | `v0.2.0` (issue #91)  | Aposentada na `v0.4.0` (`1789400000000-ContractAccountsDropLegacyVisualColumns`)         | `RETIRED`   |
| `DB-COMPAT-003` | `POSTGRES_SSL` para migração Amazon RDS → PostgreSQL auto-hospedado no Compose               | `v0.2.0`              | Aposentada na `v0.3.0` (`v0.1.3` fora de `previous.env`)                                | `RETIRED`   |
| `DB-COMPAT-004` | `users.timezone` (`DEFAULT 'America/Sao_Paulo'`) + `CHK_users_timezone_format` `NOT VALID` e fallback de cache Redis `users:id:*` | issue `#159` (PR #161) | Validação posterior (`VALIDATE CONSTRAINT`) em migration/transação separada + remoção de fallback após saída de code N de `previous.env` | `EXPAND_ACTIVE` |
| `DB-COMPAT-005` | dual-read de `email_messages.template_params` sensível (envelope `enc:v1:` ou valor legado em claro); a API sempre grava cifrado (sem flag, DEC-005) | issue `#182` (R1 da spec `email-params-encryption`) | Remover a leitura em claro em R2 quando não houver mensagem não terminal com valor em claro e R1 for o mínimo de rollback (gate SQL na seção do contrato) | `EXPAND_ACTIVE` |
| `DB-COMPAT-006` | leitura tolerante de `email_messages.template_params.first_name` no envio: valor fora da allowlist vira `cliente` em vez de `FAILED_PERMANENT` | issue `#180` | Remover `parseForDelivery` quando não houver `email_messages` não terminal criada antes do release da #180 e o release da #180 for o mínimo de rollback (gate SQL na seção do contrato) | `EXPAND_ACTIVE` |
| `DB-COMPAT-007` | coexistência do índice `ZSET` versionado `auth:sessions:v2:{userId}` (ordenado por `loginAt`) com o `SET` legado `auth:sessions:{userId}`, com dual-read e dual-cleanup | issue `#172` | Remover leitura/limpeza do `SET` legado após expiração das chaves `auth:sessions:*` (`>= 7` dias de `JWT_REFRESH_EXPIRES_IN`, contagem `0` no Redis) e saída de code N de `previous.env` | `EXPAND_ACTIVE` |
| `DB-COMPAT-008` | transição da claim `typ` (`'access'` \| `'refresh'`) em JWTs com `HS256` explícito: tokens sem `typ` (`undefined`) seguem aceitos na janela de transição; `typ` presente incompatível retorna `401` | issue `#175` | Tornar `typ` obrigatório em todos os verificadores após pelo menos `14` dias do deploy em produção e saída de code N de `previous.env` | `EXPAND_ACTIVE` |
| `DEPLOY-COMPAT-001` | imagem de runtime endurecida sem `npm`/`npx`/`corepack`/`yarn` e rollout coordenado em 2 passos no `danfy-infra` (`node` direto para migrations e worker health) | issue `#179` | Pré-requisito obrigatório antes do release para `main`/produção: atualizar `danfy-backend-deploy` e `compose.production.yml` no `danfy-infra` e aplicar `provision-backend-host`; encerrar após release estável em produção | `EXPAND_ACTIVE` |

### DB-COMPAT-001 - Default legado de `email_verification_challenges.origin` (`RETIRED` na `v0.3.0`)

**Contexto.** A feature de verificação passou a persistir `origin` na `v0.2.0`, mas a imagem
N anterior (`v0.1.3`) não enviava essa coluna ao inserir um challenge. A migration rodava antes
da imagem N+1 e permanecia aplicada se houvesse rollback.

**Expand (`v0.2.0`).** A migration `1787616000000-AddEmailVerificationResendState` adicionou,
fez backfill e manteve `origin varchar(30) NOT NULL DEFAULT 'LEGACY_UNKNOWN'`.
Code N (`v0.1.3`) continuou inserindo; code N+1 (`v0.2.0`) passou a declarar `AUTOMATIC` ou `MANUAL_RESEND`.

| Combinação                   | Compatível? | Motivo/ordem                                                       |
| ---------------------------- | ----------- | ------------------------------------------------------------------ |
| code N antes da migration    | sim         | comportamento anterior                                             |
| code N depois da migration   | sim         | o default preenchia a coluna omitida                               |
| code N+1 antes da migration  | não         | o novo mapper dependia da coluna; expand executado antes da ativação |
| code N+1 depois da migration | sim         | a aplicação grava origem explícita                                 |

**Contract executado (`v0.3.0` — `RETIRED`).** Com `v0.2.0` consolidada em produção e `v0.1.3`
fora da janela de rollback (`previous.env`), a migration incremental
`1789100000000-ContractEmailVerificationOriginDefault` executou:

```sql
ALTER TABLE "email_verification_challenges"
ALTER COLUMN "origin" DROP DEFAULT;
```

- `docs/database/schema.md` foi atualizado removendo `default 'LEGACY_UNKNOWN'` de `email_verification_challenges.origin`.
- Rollback de `v0.3.0` para `v0.2.0` permanece 100% compatível, pois `v0.2.0` sempre grava `origin` explícito (`AUTOMATIC` ou `MANUAL_RESEND`).
- A constraint `CHK_email_verification_challenges_origin` preserva o valor `'LEGACY_UNKNOWN'` para não invalidar eventuais linhas históricas até uma decisão separada provar ausência de linhas e leitores dependentes.

### DB-COMPAT-002 - Identidade visual legada de accounts (`RETIRED` na `v0.4.0`)

**Contexto.** A imagem legada anterior à `v0.2.0` lia e escrevia `accounts.color`/`accounts.icon` e desconhecia templates. Na `v0.2.0`, o sistema introduziu `account_templates` e `accounts.template_id`, mantendo `color`/`icon` e o reconciliador enquanto o rollback para a geração anterior existia.

**Expand (`v0.2.0`).** A migration `1787979500000-ExpandAccountTemplates` criou `account_templates`, adicionou `accounts.template_id` nullable e manteve `color`/`icon` sem alteração. A `v0.2.0` aceitou o contrato legado, materializou templates customizados, executou dual-write e disponibilizou o comando `account-templates:reconcile`.

**Contract — Fase 1 executada (`v0.3.0`).** Para manter rollback 100% seguro da `v0.3.0` para a `v0.2.0` (cujo `AccountOrmEntity` ainda mapeava `@Column() color` e `@Column() icon`), o contract foi dividido em duas fases:

- **Migration `1789100100000-ContractAccountsTemplateIdNotNull`:** executou `ALTER TABLE "accounts" ALTER COLUMN "template_id" SET NOT NULL;` (pré-requisito operacional validado em produção: `SELECT count(*) FROM accounts WHERE template_id IS NULL` igual a `0`), mantendo as colunas físicas `accounts.color` e `accounts.icon` como `nullable` e intocadas no banco.
- **Aplicação (`v0.3.0`):** removidos integralmente `color`/`icon` de `Account`, `AccountOrmEntity`, `AccountMapper`, DTOs de request/response (`CreateAccountDto`, `UpdateAccountDto`, `AccountResponseDto`), `AccountsController` e use cases; removidos `AccountTemplateInputConflictError` / `ACCOUNT_TEMPLATE_INPUT_CONFLICT`, `projectAccountTemplateToLegacyVisual`, `ReconcileLegacyAccountTemplatesUseCase`, `findWithoutTemplateForUpdate`, `api/src/commands/reconcile-account-templates.ts` e script npm `account-templates:reconcile`.
- **Isolamento de cache Redis:** `CacheKeys.accounts` versionado para `accounts:v2:*`, impedindo colisão de payload serializado entre `v0.2.0` e `v0.3.0` durante deploy ou rollback.

| Combinação (Fase 1 — `v0.2.0` ↔ `v0.3.0`) | Compatível? | Motivo/ordem |
| --- | --- | --- |
| `v0.2.0` antes da migration `1789100100000` | sim | comportamento baseline |
| `v0.2.0` depois da migration `1789100100000` | sim | `v0.2.0` grava `template_id` não nulo; `accounts.color` e `accounts.icon` permanecem `nullable` |
| `v0.3.0` antes da migration `1789100100000` | sim (ordem padrão: migration antes da ativação) | `v0.3.0` não escreve `color`/`icon` (já `nullable`) e sempre grava `template_id` não nulo |
| `v0.3.0` depois da migration `1789100100000` | sim | estado alvo da `v0.3.0` |

**Contract — Fase 2 executada (`v0.4.0` — `RETIRED`).** Com `v0.3.0` consolidada em produção desde `2026-12-02` e `v0.2.0` fora da janela de rollback (`previous.env` atualizado para `v0.3.0` no rollout da `v0.4.0`), a migration incremental `1789400000000-ContractAccountsDropLegacyVisualColumns` executou o encerramento físico:

```sql
ALTER TABLE "accounts"
DROP COLUMN IF EXISTS "color",
DROP COLUMN IF EXISTS "icon";
```

| Combinação (Fase 2 — `v0.3.0` ↔ `v0.4.0`) | Compatível? | Motivo/ordem |
| --- | --- | --- |
| `v0.3.0` antes da migration `1789400000000` | sim | comportamento baseline da `v0.3.0` (aplicação e `AccountOrmEntity` já não leem nem escrevem `color`/`icon`) |
| `v0.3.0` depois da migration `1789400000000` | sim | rollback da `v0.4.0` para `v0.3.0` é 100% seguro sem reverter banco |
| `v0.4.0` antes da migration `1789400000000` | sim | `v0.4.0` não referencia `color`/`icon` (deploy padrão mantém migration antes da ativação) |
| `v0.4.0` depois da migration `1789400000000` | sim | estado alvo com `color` e `icon` removidas e `template_id` `NOT NULL` |

- `docs/database/schema.md`, `docs/accounts/**` e as specs históricas aplicáveis foram atualizados removendo `color` e `icon`, e `DB-COMPAT-002` passa a `RETIRED`.

### DB-COMPAT-003 - Migração para PostgreSQL auto-hospedado no Compose (`RETIRED` na `v0.3.0`)

**Contexto.** Na `v0.2.0`, a persistência migrou do Amazon RDS para o PostgreSQL 16 no Compose da VM na rede interna (`app-network`) sem TLS (`POSTGRES_SSL=false`). A imagem legada `v0.1.3` forçava `ssl: { rejectUnauthorized: false }` incondicionalmente em `NODE_ENV=production`.

**Expand / Adição de capacidade (`v0.2.0`).** A variável `POSTGRES_SSL` passou a explicitar o uso de TLS ou desligá-lo, mantendo por default o comportamento com TLS em produção para compatibilidade retroativa com ambientes gerenciados.

| Combinação | Compatível? | Motivo/ordem |
| --- | --- | --- |
| code N (`v0.1.3`) com RDS (TLS) | sim | comportamento baseline anterior |
| code N (`v0.1.3`) com PostgreSQL Compose (sem TLS) | não | code N forçava SSL e o PostgreSQL interno rejeitava conexão sem TLS |
| code N+1 (`v0.2.0+`) com PostgreSQL Compose (`POSTGRES_SSL=false`) | sim | topologia ativa em produção |
| code N+1 (`v0.2.0+`) com PostgreSQL gerenciado / TLS (`POSTGRES_SSL` ausente) | sim | default de produção com TLS preservado |

**Aposentadoria (`v0.3.0` — `RETIRED`).** A release `v0.2.0` contendo `POSTGRES_SSL` foi ativada com sucesso na topologia Compose e `v0.1.3` deixou de ser alvo elegível em `previous.env`. A variável `POSTGRES_SSL` permanece como configuração estável da aplicação, e o contrato transitório de migração está encerrado.

### DB-COMPAT-004 - Coluna aditiva `users.timezone`, `CHK_users_timezone_format` `NOT VALID` e fallback no cache Redis (`EXPAND_ACTIVE`)

**Contexto.** A feature de Orçamentos Mensais (Issue `#159`, PR `#161`) introduz o cálculo de data civil por usuário via `users.timezone`. Em produção, a tabela `users` já está populada e pode receber escritas concorrentes durante o deploy; portanto, adicionar a `CHECK` constraint diretamente sem `NOT VALID` faria um full-table scan sob `ACCESS EXCLUSIVE`, enfileirando requisições que atualizam `users`. Além disso, payloads já armazenados no cache Redis `users:id:*` pela imagem `N` não possuem o campo `timezone`, exigindo compatibilidade bidirecional de leitura/escrita durante deploy e rollback.

**Expand (Issue `#159` — migration `1789300000000-AddUserTimezoneAndBudgets.ts`).**
- A migration adiciona `users.timezone varchar(64) NOT NULL DEFAULT 'America/Sao_Paulo'` e cria `CHK_users_timezone_format` como `NOT VALID` (`CHECK ("timezone" ~ '^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+){0,2}$') NOT VALID`), operação metadata-only em $O(1)$ que evita full-table scan sob `ACCESS EXCLUSIVE` e passa a validar imediatamente todos os novos `INSERT`/`UPDATE`.
- Code `N` continua inserindo e atualizando `users` sem informar `timezone` (o PostgreSQL preenche `'America/Sao_Paulo'` via `DEFAULT`).
- Code `N+1` grava `timezone` explícito (`SUPPORTED_USER_TIMEZONES`) e aplica fallback defensivo via `resolveSupportedUserTimezone(cached.timezone)` (retornando `DEFAULT_USER_TIMEZONE` = `'America/Sao_Paulo'`) para payloads legados em `users:id:*` no Redis.

| Combinação | Compatível? | Motivo/ordem |
| --- | --- | --- |
| code `N` antes da migration `1789300000000` | sim | comportamento baseline sem coluna `timezone` |
| code `N` depois da migration `1789300000000` | sim | `users.timezone` possui `DEFAULT 'America/Sao_Paulo'`, ignorado por code `N`; rollback da aplicação não requer rollback de banco |
| code `N+1` antes da migration `1789300000000` | não | `UserOrmEntity` mapeia `users.timezone`; deploy executa a migration de expand antes de ativar code `N+1` |
| code `N+1` depois da migration `1789300000000` | sim | banco possui `users.timezone` + `CHK_users_timezone_format` (`NOT VALID`) e `CachedUserRepository` aplica fallback `DEFAULT_USER_TIMEZONE` para cache legado |

> Nota (Issue `#173`): o cache de perfil passou a usar a chave versionada `users:v2:id:*` e a chave `users:id:*` deixou de ser lida. O fallback de `timezone` em `CachedUserRepository` permanece apenas como defesa; o gate abaixo sobre expiração de payloads legados `users:id:*` fica automaticamente satisfeito para code `N+1`.

**Gate objetivo para validação da constraint (próxima fase — Contract parcial de banco).**
- Confirmar rollout concluído da migration `1789300000000-AddUserTimezoneAndBudgets.ts` e ausência de linhas inválidas em `users`:
  ```sql
  SELECT COUNT(*) FROM "users"
  WHERE "timezone" !~ '^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+){0,2}$';
  -- esperado: 0
  ```
- Para aposentadoria completa de `DB-COMPAT-004` (remoção opcional do fallback em `CachedUserRepository` e atualização do estado para `RETIRED`), exigir adicionalmente que code `N` tenha saído da janela de rollback (`previous.env`) e que os payloads legados de `users:id:*` sem `timezone` tenham expirado do Redis.

**SQL exato da validação posterior (em transação/migration incremental separada).**

```sql
ALTER TABLE "users"
VALIDATE CONSTRAINT "CHK_users_timezone_format";
```

- O `VALIDATE CONSTRAINT` adquire lock `SHARE UPDATE EXCLUSIVE` (não bloqueia leituras `SELECT` nem escritas `INSERT`/`UPDATE`/`DELETE` em `users`) e promove `convalidated = true` em `pg_constraint`.
- Ao executar essa migration incremental (e após expiração do rollback de code `N`), atualizar `docs/database/schema.md` removendo a indicação `NOT VALID` de `CHK_users_timezone_format` e atualizar este registro para `RETIRED`.

### DB-COMPAT-005 - Dual-read de `email_messages.template_params` sensível: envelope cifrado ou valor legado em claro (`EXPAND_ACTIVE`)

**Contexto.** Issue `#182`. `email-verification:v1` persistia `verification_url` (link com o token bruto) em claro em `email_messages.template_params`. A spec [`email-params-encryption`](../specs/notifications/email-params-encryption/specs/requirements.md) passa a persistir parâmetros sensíveis como envelope `enc:v1:<keyId>:<iv>:<tag>:<ciphertext>` (AES-256-GCM) e a descartá-los ao entrar em estado terminal. Não há mudança de schema: a coluna continua `jsonb`, mas muda o formato persistido de um valor dentro dela, o que exige shim de rollout.

**Expand (R1 — release que introduz a spec).**
- O worker (`SendEmailMessageUseCase`) aceita envelope cifrado e valor legado em claro (dual-read) para todo parâmetro sensível do template.
- Transições terminais (`markSent`, `markFailedPermanent`, `cancel`) removem os parâmetros sensíveis de `template_params` na mesma escrita.
- A migration de dados `1789500000000-ScrubTerminalEmailMessageVerificationUrl` (R1) remove `verification_url` de linhas já terminais. Não altera schema nem mensagens não terminais; seu `down` é no-op documentado (dado descartado por segurança).
- A API sempre grava envelopes; não há flag de escrita nem flip (DEC-005 da spec). `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY` é obrigatória em API e worker (boot falha sem chave válida), então a chave precisa estar nos env files dos dois processos antes do deploy (pré-requisito no `danfy-infra`).

| Combinação                                                     | Compatível? | Motivo/ordem                                                                                                                     |
| -------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| code N (anterior a R1) antes da migration de limpeza           | sim         | baseline: lê valor em claro                                                                                                      |
| code N depois da migration de limpeza                          | sim         | a migration só remove valores de linhas terminais, que code N não lê                                                             |
| code N com envelopes no banco                                  | parcial     | possível na sobreposição de deploy (API N+1 grava envelope enquanto um worker N ainda consome): o worker N enviaria o e-mail de verificação com link quebrado, recuperável por reenvio (risco aceito, DEC-005). **Rollback para imagem anterior a R1 quebra mensagens cifradas ainda pendentes** |
| code N+1 (R1) antes da migration                               | sim         | não há mudança de schema; o dual-read funciona sem a limpeza                                                                     |
| code N+1 (R1) depois da migration                              | sim         | estado alvo                                                                                                                      |
| code N+1 (R1) sem `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY`       | não         | API e worker falham no boot; a chave deve estar nos env files antes do deploy                                                    |
| code N+1 (R1) com chave                                        | sim         | a API grava envelope e o worker decifra; lê também valores legados em claro                                                     |

**Ordem de deploy.** (1) `danfy-infra` injeta as variáveis `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_*` nos env files de API e worker (valor de produção no Bitwarden Secrets Manager, projeto `Danfy Production`); (2) deploy de R1 (migration de limpeza e worker com dual-read; a API já grava cifrado). Não há flip. R1 passa a ser o mínimo de rollback de imagem assim que houver mensagens cifradas pendentes; mensagens legadas em claro criadas por uma API anterior durante a sobreposição continuam sendo lidas pelo dual-read.

**Ordem de rotação de chave.** Primeiro o worker recebe `_KEY`/`_KEY_ID` novos e `_PREVIOUS_KEY`/`_PREVIOUS_KEY_ID` com a chave antiga (ids distintos); só depois a API passa a escrever com a chave nova. Nunca a API antes do worker: envelope com `keyId` desconhecido pelo worker falha na decifragem e a falha é permanente (`FAILED_PERMANENT`, sem retry). A chave anterior só sai quando não houver mensagem não terminal cifrada com ela.

**Gate objetivo de remoção (R2 — contract).** Remover a leitura em claro somente quando **ambas** as condições forem comprovadas:

1. não existe mensagem não terminal com valor sensível em claro:
   ```sql
   SELECT COUNT(*) FROM "email_messages"
   WHERE "status" NOT IN ('SENT', 'FAILED_PERMANENT', 'CANCELED')
     AND "template_params" ? 'verification_url'
     AND "template_params" ->> 'verification_url' NOT LIKE 'enc:v1:%';
   -- esperado: 0
   ```
2. R1 é a versão mínima de rollback (code N anterior a R1 saiu de `previous.env`).

**Limpeza exata do contract (R2).** Antes de remover o ramo legado, reexecutar a limpeza de `verification_url` em linhas terminais: workers de code N ativos durante a janela de deploy podem ter marcado linhas como terminais sem descartar o valor, e a migration `1789500000000-ScrubTerminalEmailMessageVerificationUrl` já foi aplicada e não roda de novo. Verificar o volume antes:

```sql
SELECT COUNT(*) FROM "email_messages"
WHERE "status" IN ('SENT', 'FAILED_PERMANENT', 'CANCELED')
  AND "template_params" ? 'verification_url';
-- esperado: 0 após a limpeza
```

Se a contagem for maior que 0, executar a limpeza (`UPDATE "email_messages" SET "template_params" = "template_params" - 'verification_url' WHERE ...` com o mesmo predicado) em lotes se o volume for grande, em migration nova de dados (nunca editando a migration aplicada). Depois, remover do `SendEmailMessageUseCase` o ramo que usa valor sensível em claro (a partir de então, valor sensível sem envelope válido falha com `EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED`), remover os testes do ramo legado, atualizar `docs/notifications/email-templates/email-verification.md` e `docs/database/schema.md` e marcar este registro como `RETIRED` com a versão de remoção. Ausência de evidência mantém o contrato ativo.

### DB-COMPAT-006 - Leitura tolerante de `first_name` em `email_messages.template_params` (`EXPAND_ACTIVE`)

**Contexto.** A issue `#180` restringiu `first_name` (2 a 50 caracteres, letras Unicode, espaço, hífen e apóstrofo) no cadastro, no domínio e no contrato dos templates. O envio (`SendEmailMessageUseCase`) relê `email_messages.template_params` já persistidos e os valida contra o mesmo contrato. Intenções em voo criadas por code N (antes da `#180`) podem trazer `first_name` fora da regra: parte local do e-mail (`john.doe`), nome legado com dígitos ou acima de 50 caracteres. Sem tolerância, o schema estrito levaria a `FAILED_PERMANENT` e o usuário perderia o link de verificação.

**Mecanismo (sem migration).** A allowlist é estrita só na **criação** (`EmailTemplateContractRegistry.validate`/`parse`, usados pelos 4 `Create*EmailMessageUseCase`). No **envio**, `EmailTemplateContractRegistry.parseForDelivery` substitui um `first_name` string fora da regra por `EMAIL_GREETING_FALLBACK_NAME` (`cliente`) antes de aplicar o mesmo schema; os demais campos continuam estritos. Vale para os 4 templates V1.

| Combinação | Compatível? | Motivo/ordem |
| --- | --- | --- |
| code N antes do deploy da `#180` | sim | baseline: criação e envio sem allowlist |
| code N depois do deploy da `#180` (rollback) | sim | nenhuma mudança de schema/dados; intenções criadas pela `#180` têm `first_name` válido ou `cliente` |
| code N+1 (`#180`) enviando intenção criada por code N | sim | `parseForDelivery` normaliza `first_name` para `cliente` em vez de falhar |
| code N+1 (`#180`) criando intenção | sim | criação estrita; nome legado já cai em `cliente` antes da validação |

**Gate objetivo de remoção.**
1. Não há intenção pendente criada por code N:
   ```sql
   SELECT COUNT(*) FROM "email_messages"
   WHERE "status" NOT IN ('SENT', 'FAILED_PERMANENT', 'CANCELED')
     AND "created_at" < '<instante do deploy da #180>';
   -- esperado: 0
   ```
2. O release da `#180` é a versão mínima de rollback (code N sai de `previous.env`).

**Limpeza exata do contract.** Remover `parseForDelivery` e `normalizeStoredFirstName` do registry, voltar `SendEmailMessageUseCase` a `parse`, remover os testes de leitura tolerante, atualizar `docs/notifications/email-templates/template-model.md` e marcar este registro como `RETIRED` com a versão de remoção. Ausência de evidência mantém o contrato ativo.

### DB-COMPAT-007 - Limite de sessões ativas em `ZSET` versionado (`EXPAND_ACTIVE`)

**Contexto.** A issue `#172` (spec [`session-limit`](../specs/auth/session-limit/specs/design.md)) introduz o teto de `10` sessões ativas por usuário (`AUTH_CONSTANTS.sessions.maxActivePerUser = 10`) com descarte atômico das sessões mais antigas. Antes da `#172`, cada usuário tinha o índice de sessões armazenado em `auth:sessions:{userId}` como Redis `SET` (não ordenado). Alterar o tipo dessa chave in-place causaria erro `WRONGTYPE` durante o deploy ou em caso de rollback para code N.

**Expand (issue `#172`, sem migration de banco).**
- Novo índice `ZSET` versionado `auth:sessions:v2:{userId}` (membros = `jti`, score = timestamp de `loginAt` em ms, TTL renovado para `JWT_REFRESH_EXPIRES_IN`).
- `CREATE_REFRESH_SESSION_SCRIPT` grava no `ZSET` `v2`, poda órfãos, contabiliza sessões vivas no `SET` legado `auth:sessions:{userId}` e descarta atomicamente o excedente (priorizando sessões legadas mais antigas), removendo em conjunto `auth:rt:*` e `auth:rt-family:*` (condicionalmente).
- `CONSUME_REFRESH_SESSION_SCRIPT` e `REVOKE_REFRESH_SESSION_SCRIPT` operam sobre `auth:sessions:v2:{userId}` e executam `SREM` em `auth:sessions:{userId}` em paralelo (dual-cleanup); sessões legadas rotacionadas migram naturalmente para `v2`.
- `getActiveSessions` e `revokeAllSessions` executam dual-read e dual-cleanup em `auth:sessions:v2:{userId}` e `auth:sessions:{userId}` sem nunca alterar o tipo Redis da chave legada.

| Combinação | Compatível? | Motivo/ordem |
| --- | --- | --- |
| code N antes do deploy | sim | baseline (`SET auth:sessions:{userId}`) |
| code N+1 lendo/consumindo/revogando sessões criadas por code N | sim | dual-read e dual-cleanup sobre `auth:sessions:{userId}`; rotação migra a sessão para `v2` |
| code N após rollback (com sessões gravadas por code N+1) | sim | `auth:sessions:{userId}` permanece `SET` (sem `WRONGTYPE`); `auth:rt:*` e `auth:rt-family:*` mantêm formato idêntico |
| code N+1 em operação normal | sim | teto atômico de 10 sessões em `auth:sessions:v2:{userId}` |

**Gate objetivo de remoção (R2 — contract).** Remover o shim somente quando **ambas** as condições forem comprovadas:
1. Decorridos pelo menos `7` dias (`JWT_REFRESH_EXPIRES_IN`) após o deploy estável em produção e confirmação no Redis de cache que não existem chaves legadas ativas (`SCAN 0 MATCH "auth:sessions:*" COUNT 1000` sem chaves fora de `auth:sessions:v2:*`).
2. Code N anterior à `#172` saiu da janela de rollback (`previous.env`).

**Limpeza exata do contract.** Remover `CacheKeys.auth.userSessions` (chave legada `auth:sessions:{userId}`), remover o 4º/5º `KEY` legado e os ramos de dual-read/dual-cleanup em `create-refresh-session.script.ts`, `consume-refresh-session.script.ts`, `revoke-refresh-session.script.ts` e `RedisSessionRepository`, remover os testes específicos de compatibilidade com o `SET` legado, atualizar `docs/auth/reference/redis-keys.md` e marcar este registro como `RETIRED`. Ausência de evidência mantém o contrato ativo.

### DB-COMPAT-008 - Transição da claim `typ` em JWTs com `HS256` explícito (`EXPAND_ACTIVE`)

**Contexto.** A issue `#175` (spec [`jwt-secrets-and-token-type`](../specs/auth/jwt-secrets-and-token-type/specs/design.md)) adiciona a claim explícita `typ` (`'access'` | `'refresh'`) nos payloads JWT emitidos por `GenerateTokenUseCase` e fixa explicitamente o algoritmo `HS256` na assinatura e na verificação. Tokens emitidos por code N antes do deploy não possuem a claim `typ`; exigir `typ` imediatamente na mesma release invalidaria sessões válidas em produção e impediria rollback sem logout em massa.

**Expand (issue `#175`, sem migration de banco).**
- `GenerateTokenUseCase` passa a emitir `typ: 'access'` no access token e `typ: 'refresh'` no refresh token, ambos assinados explicitamente com `algorithm: 'HS256'` e `issuer`.
- `JwtStrategy`, `JwtRefreshStrategy`, `RefreshTokenValidationService` e `LogoutUseCase` restringem explicitamente a verificação a `algorithms: ['HS256']` e validam `payload.typ`:
  - qualquer `typ` presente e incompatível (ex.: `'refresh'` usado como access token, `'access'` usado como refresh token, ou valor desconhecido) é rejeitado imediatamente com `401`;
  - durante a janela de transição, tokens legados sem `typ` (`payload.typ === undefined`) continuam sendo aceitos.

| Combinação | Compatível? | Motivo/ordem |
| --- | --- | --- |
| code N validando token emitido por code N+1 (com `typ`) | sim | code N ignora claims extras no payload JWT; rollback sem logout em massa |
| code N+1 validando token emitido por code N (sem `typ`) | sim | `payload.typ === undefined` é aceito durante a janela de transição |
| code N+1 recebendo token com `typ` presente e incompatível | rejeitado (`401`) | `payload.typ !== undefined && payload.typ !== expected` bloqueia confusão de token |
| code N+1 recebendo token novo (com `typ` compatível) | sim | estado alvo |

**Gate objetivo de remoção (R2 — contract).** Tornar `typ` obrigatório somente quando **ambas** as condições forem comprovadas:
1. Decorridos **pelo menos `14` dias** após o deploy em produção (cobrindo com margem o TTL máximo de refresh tokens legados emitidos antes do deploy).
2. Code N anterior à `#175` saiu da janela de rollback (`previous.env`).

**Limpeza exata do contract.** Alterar `JwtPayloadDto.typ` para obrigatório, remover a tolerância `payload.typ !== undefined` em `JwtStrategy`, `JwtRefreshStrategy`, `RefreshTokenValidationService` e `LogoutUseCase` (passando a exigir `payload.typ === JwtTokenType.ACCESS` / `JwtTokenType.REFRESH`), ajustar os testes unitários/E2E de token sem `typ` para esperar `401` (`INVALID_TOKEN_TYPE` / `InvalidRefreshTokenError`), atualizar `docs/security/README.md` e marcar este registro como `RETIRED`. Ausência de evidência mantém o contrato ativo.

### DEPLOY-COMPAT-001 - Imagem de runtime endurecida sem `npm` e rollout em 2 passos no `danfy-infra` (`EXPAND_ACTIVE`)

**Contexto.** A issue `#179` (spec [`runtime-image-hardening`](../specs/platform/runtime-image-hardening/specs/design.md)) endurece `api/Dockerfile` em 3 estágios e remove `npm`, `npx`, `corepack` e `yarn` do estágio final de produção (mantendo `/app/dist` e `/app/node_modules` somente leitura para `USER app` e eliminando `.trivyignore`). No host de produção provisionado pelo repositório `danfy-infra`, o script `danfy-backend-deploy` e o `compose.production.yml` executavam `npm run migration:run:prod` e `npm run health:worker` dentro dos containers — comandos que falhariam assim que a imagem endurecida fosse ativada.

**Pré-requisito obrigatório de rollout em 2 passos (antes do próximo release para `main`/produção).**
- **Passo 1 (`danzSTK/danfy-infra`, obrigatório antes do release):** atualizar `danfy-backend-deploy` e `compose.production.yml` para invocar o runtime `node` diretamente e aplicar `provision-backend-host` na VM de produção:
  - migrations: `node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js`
  - healthcheck do worker: `node dist/worker-health.js`
- **Passo 2 (`personal-finance-backend`):** publicar o release com a imagem endurecida sem `npm` (e sem `.trivyignore`) para `main`/produção.

Ambos os comandos `node` são **100% compatíveis** tanto com a imagem atual (`v0.4.x`, code N) quanto com a imagem endurecida sem `npm` (code N+1), preservando deploy zero-downtime e rollback imediato para `v0.4.x` sem reverter infraestrutura.

| Combinação | Compatível? | Motivo/ordem |
| --- | --- | --- |
| `danfy-infra` antigo (`npm run ...`) + code N (`v0.4.x`) | sim | baseline anterior |
| `danfy-infra` antigo (`npm run ...`) + code N+1 (sem `npm`) | **não** | container de produção não possui binário `npm`; Passo 1 é pré-requisito bloqueante |
| `danfy-infra` atualizado (`node ...`) + code N (`v0.4.x`) | sim | `v0.4.x` já possui `node`, `dist/worker-health.js` e `node_modules/typeorm/cli.js`; rollback 100% preservado |
| `danfy-infra` atualizado (`node ...`) + code N+1 (sem `npm`) | sim | estado alvo endurecido |

**Gate objetivo de encerramento.** Confirmar:
1. PR no `danfy-infra` mergeada e `provision-backend-host` executado na VM de produção;
2. Release contendo a `#179` promovido para `main`/produção com migrations e healthcheck do worker executando via `node` com sucesso.

Após comprovação dos dois itens, marcar este registro como `RETIRED` com a versão de release. Ausência de evidência mantém o pré-requisito ativo.

## Registro De Novos Contratos

Cada compatibilidade nova deve registrar:

- identificador estável e estado (`EXPAND_ACTIVE`, `MIGRATING`, `READY_TO_CONTRACT` ou `RETIRED`);
- migration e release que introduziram a expansão;
- matriz N/N+1 e ordem de deploy/rollback;
- mecanismo temporário e telemetria ou consulta que comprova sua aposentadoria;
- versão mínima e condição objetiva de remoção;
- SQL, código, configuração e documentação exatos que o contract removerá.

Uma PR de contract deve apontar para o ID, demonstrar o gate e atualizar este
registro. Ausência de evidência mantém o contrato ativo.
