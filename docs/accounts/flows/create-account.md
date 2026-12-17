---
area: accounts
type: flow
status: current
endpoint: POST /accounts
related:
  - ../concepts/account.md
  - ../concepts/account-type.md
  - ../../integrations/accounts/create-account.md
---

# Create Account

Cria uma account para o usuário autenticado.

## Fluxo Atual

0. `initialBalanceCents`, quando informado, deve ficar entre `0` e `100_000_000_000` (DTO `400 VALIDATION_ERROR`; domínio `400 INVALID_ACCOUNT`).

1. Controller recebe `CreateAccountDto` (campos legados `color` e `icon` não existem no DTO e são rejeitados com `400 VALIDATION_ERROR`).
2. `userId` vem de `@CurrentUser()`.
3. Para `template.type=institutional`, consulta o ID e confirma que o template persistido é institucional e ativo.
4. Para `template.type=custom` (ou quando `template` é omitido), cria um template `CUSTOM` privado pertencente ao usuário sem confiar em classificação persistida enviada pelo cliente.
5. Verifica se o usuário já possui default account e remove o default anterior quando necessário.
6. Persiste o template (quando customizado) e a account com `templateId` obrigatório na mesma transação.
7. Invalida/atualiza o cache de contas no namespace `accounts:v2:*`.
8. Controller retorna `AccountResponseDto` com `templateId` (não nulo) e `template`, sem campos legados `color`/`icon`.

## Observação V0

A criação manual de `CASH` será bloqueada quando o fluxo de onboarding criar a CASH estrutural do usuário.
