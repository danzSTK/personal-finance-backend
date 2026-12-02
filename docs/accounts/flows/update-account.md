---
area: accounts
type: flow
status: current
endpoint: PATCH /accounts/:id
related:
  - ../concepts/cash-account.md
  - ../concepts/account-balance.md
  - ../../integrations/accounts/update-account.md
---

# Update Account

Atualiza campos editáveis de uma account.

## Fluxo Atual

1. Controller recebe `UpdateAccountDto` (campos legados `color` e `icon` não existem no DTO e são rejeitados com `400 VALIDATION_ERROR`).
2. `userId` vem de `@CurrentUser()`.
3. Use case busca account por `accountId + userId`.
4. Se não existir, retorna `404`.
5. Se estiver arquivada, retorna conflito.
6. Se não houver nenhum campo de patch, retorna conflito.
7. Confirma uma referência institucional ativa ou cria/atualiza o template customizado por regra do backend (quando o nome da account muda e o template atual é `CUSTOM`, o nome do template customizado também é sincronizado).
8. Aplica apenas campos definidos e atualiza `templateId` quando o template muda, sem dual-write em colunas legadas.
9. Salva os aggregates na mesma transação, atualiza/invalida o cache (`accounts:v2:*`) e retorna a account atualizada.

## Campos Comuns

- `name`
- `type`
- `template`
- `includeInTotal`

## Regras Planejadas

- `CASH` só poderá alterar nome, cor, ícone e `includeInTotal`.
- `initialBalanceCents` deve ser editável apenas enquanto não existir movimentação.
