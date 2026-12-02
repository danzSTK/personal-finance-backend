---
area: platform
type: spec-decisions
status: current
supersedes:
  - ../../../accounts/account-templates/specs/decisions.md
  - ../../../../accounts/decisions/account-template-rollout-preserves-v0-3.md
related:
  - ./requirements.md
  - ./design.md
  - ../../../../architecture/compatibility.md
  - ../../../../database/migration-rollout.md
  - ../../../accounts/account-templates/specs/decisions.md
  - ../../../auth/email-verification/specs/decisions.md
---

# Decisions — Contracts de Compatibilidade da v0.3.0

> [!NOTE]
> Estas decisões **substituem** as decisões temporárias de compatibilidade `expand`/`migrate` (`color`/`icon`, `accounts.template_id` nullable e reconciliação) registradas em [`docs/specs/accounts/account-templates/specs/decisions.md`](../../../accounts/account-templates/specs/decisions.md) e [`docs/accounts/decisions/account-template-rollout-preserves-v0-3.md`](../../../../accounts/decisions/account-template-rollout-preserves-v0-3.md) (marcadas como `historical`), além da cláusula transitória de `DEFAULT 'LEGACY_UNKNOWN'` de [`docs/specs/auth/email-verification/specs/decisions.md`](../../../auth/email-verification/specs/decisions.md).

## DEC-001 - Dividir o contract de `DB-COMPAT-002` em duas fases para preservar rollback para `v0.2.0`

Status: accepted

Decision:
Na `v0.3.0` (Fase 1), executar apenas `ALTER TABLE accounts ALTER COLUMN template_id SET NOT NULL` e remover completamente `color`/`icon` e o reconciler do código da aplicação, mantendo fisicamente as colunas `accounts.color` e `accounts.icon` (já `nullable`) no PostgreSQL até a `v0.4.0` (Fase 2, `DROP COLUMN`).

Reason:
A imagem `v0.2.0` atualmente em produção (e elegível em `previous.env` para rollback) ainda declara `@Column() color` e `@Column() icon` no `AccountOrmEntity`. Como o TypeORM gera queries selecionando e gravando explicitamente todas as colunas mapeadas, executar `DROP COLUMN color/icon` na `v0.3.0` quebraria todas as operações de `accounts` caso fosse necessário reverter para `v0.2.0`. Já `SET NOT NULL` em `template_id` é 100% compatível com `v0.2.0`, pois todos os casos de uso da `v0.2.0` sempre gravam `template_id` não nulo.

Impact:
- `v0.3.0` fica completamente livre de shims legados, dual-read, dual-write e reconciler.
- Rollback para `v0.2.0` continua 100% funcional sem reverter banco.
- `v0.4.0` precisará apenas de uma migration de 2 comandos (`DROP COLUMN color`, `DROP COLUMN icon`) e atualização documental para marcar `DB-COMPAT-002` como `RETIRED`.

## DEC-002 - Versionar chaves Redis de `accounts` (`v2`) na remoção de `color`/`icon`

Status: accepted

Decision:
Atualizar o prefixo das chaves em `CacheKeys.accounts` para `accounts:v2:*`.

Reason:
Durante a transição ou um eventual rollback entre `v0.2.0` e `v0.3.0`, entradas de cache serializadas sem `color`/`icon` pela `v0.3.0` poderiam ser lidas pela `v0.2.0` (onde `UpdateAccountUseCase` comparava `account.color` com a projeção do template para detectar divergência legada). Isolar o namespace no Redis elimina qualquer risco de leitura cruzada com custo zero.

Impact:
Na primeira leitura após o deploy da `v0.3.0`, cada usuário terá um cache miss único (cold cache) seguido de população no formato novo; as chaves antigas expiram naturalmente pelo TTL de 5 minutos.

## DEC-003 - Manter `'LEGACY_UNKNOWN'` na constraint `CHECK` de `email_verification_challenges.origin`

Status: accepted

Decision:
Aposentar `DB-COMPAT-001` removendo somente o `DEFAULT 'LEGACY_UNKNOWN'`, preservando `'LEGACY_UNKNOWN'` no `CHECK`.

Reason:
Conforme já estabelecido em `docs/architecture/compatibility.md`, a remoção do valor do `CHECK` exige comprovação separada de ausência de linhas históricas e leitores. Remover o `DEFAULT` já elimina o risco de novas inserções omitirem `origin`.

Impact:
`DB-COMPAT-001` passa para `RETIRED` na `v0.3.0` sem risco para linhas históricas.

## DEC-004 - Remover `ACCOUNT_TEMPLATE_INPUT_CONFLICT` junto com os campos legados do DTO

Status: accepted

Decision:
Remover `AccountTemplateInputConflictError` e o mapeamento `ACCOUNT_TEMPLATE_INPUT_CONFLICT` do filtro global de exceções.

Reason:
O erro existia unicamente para sinalizar combinação de `template` com `color`/`icon` legados no mesmo payload. Com a remoção de `color`/`icon` de `CreateAccountDto` e `UpdateAccountDto`, qualquer envio desses campos passa a ser rejeitado na borda HTTP pela validação estrita (`400`, `forbidNonWhitelisted`), tornando o erro de conflito inalcançável.

Impact:
Código de erro removido de `docs/integrations/errors.md` e do filtro global; nenhum outro módulo referencia esse código.
