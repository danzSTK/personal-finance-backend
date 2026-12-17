---
area: accounts
type: reference
status: current
related:
  - ../concepts/account.md
  - ../concepts/cash-account.md
  - ../concepts/default-account.md
---

# Invariants

## Atuais

- Dado de account sempre pertence a um `userId`.
- Controller usa `@CurrentUser()`; `userId` não vem do body.
- Account default não pode ser arquivada.
- Account arquivada não pode virar default.
- Usuário precisa manter pelo menos uma account ativa.
- `initialBalanceCents` de account nova é inteiro entre `0` e `100_000_000_000` (R$ 1 bilhão), validado em DTO e domínio; contas legadas acima do teto continuam carregáveis.
- O volume da account (`initialBalanceCents` + soma de `amount_cents` das transactions não deletadas em que ela participa) nunca passa de `Number.MAX_SAFE_INTEGER`; `transactions` rejeita escritas que o ultrapassariam com `ACCOUNT_AMOUNT_LIMIT_EXCEEDED` (ver [Amount and volume limits](../../transactions/decisions/amount-and-volume-limits.md)).
- Accounts arquivadas não aparecem por padrão.
- `includeInTotal=false` remove a account dos totais agregados e relatórios gerais.
- Accounts fora dos totais ainda podem aparecer quando pedidas explicitamente.
- Identidade visual é referenciada obrigatoriamente por `account.templateId` (`NOT NULL` no banco e no domínio a partir da `v0.3.0`).
- `Account` e `AccountTemplate` são aggregates separados; o vínculo não implica persistência em cascata.
- `template.type` em create/update é intenção do comando; o backend confirma ou cria o tipo persistido sem confiar na classificação do cliente.
- Template institucional é global e não pode ser alterado pelo usuário.
- Template customizado só pode ser selecionado/alterado por seu owner autenticado.
- Template institucional inativo não aceita nova associação, mas continua renderizando accounts existentes.
- Os shims legados `color`/`icon` e o dual-write foram removidos da aplicação na `v0.3.0` (`DB-COMPAT-002` Fase 1) com cache isolado em `accounts:v2:*`, e as colunas físicas legadas `accounts.color` e `accounts.icon` foram removidas do PostgreSQL na `v0.4.0` (`DB-COMPAT-002` Fase 2 via `1789400000000-ContractAccountsDropLegacyVisualColumns`, estado `RETIRED`).

## Planejadas

- Usuário terá exatamente uma `CASH`.
- `CASH` será criada no onboarding.
- `CASH` não poderá ser arquivada, deletada, duplicada nem trocar de tipo.
- Delete só será permitido sem qualquer movimentação ou vínculo financeiro.
- Saldo será sempre derivado do histórico.
- Transferências entre accounts serão neutras e atômicas.
- `initialBalanceCents` será editável apenas antes da primeira movimentação ou vínculo financeiro.
