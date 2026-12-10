---
area: auth
type: flow
status: current
related:
  - ../change-password/index.md
  - ../change-password/flow/README.md
  - ../change-password/decisions/README.md
  - ../reference/endpoints.md
  - ../reference/error-codes.md
  - ../reference/redis-keys.md
  - ../../specs/auth/change-password/specs/design.md
---

# Alteração de senha autenticada

`POST /auth/password/change` recebe `currentPassword` e `newPassword`. O usuário
e a sessão vêm do JWT validado; o body nunca escolhe ownership.

A rota exige e-mail verificado: conta `PENDING_EMAIL_VERIFICATION` recebe
`403 EMAIL_VERIFICATION_REQUIRED` em `POST /auth/password/change` e em
`GET /auth/password/change/status`.

Fluxo resumido:

1. o guard técnico limita custo por fingerprints HMAC de IP e sessão;
2. o DTO valida tamanho em caracteres e o máximo de 72 bytes UTF-8 das senhas;
3. Redis informa bloqueio, cooldown, limite diário ou mutação pendente;
4. estado ausente é reconstruído por `password_change_events`;
5. uma barreira Redis serializa o fluxo antes do bcrypt;
6. a transação bloqueia o usuário e confirma a senha atual;
7. falha grava auditoria e pode iniciar um bloqueio;
8. sucesso troca o hash, incrementa `credential_version` e grava outbox;
9. os tokens anteriores falham pela versão e as sessões Redis são removidas;
10. a resposta limpa os cookies de access e refresh.

O primeiro bloqueio após cinco falhas em 15 minutos dura uma hora. Um novo
bloqueio iniciado até 24 horas depois do anterior dura 24 horas. Alterações
concluídas possuem cooldown de 10 minutos e limite de três em 24 horas.

O PostgreSQL é o histórico auditável. Redis é a projeção operacional e usa
`noeviction`; indisponibilidade impede temporariamente esta ação crítica.

Antes de abrir a tela, o frontend pode chamar
`GET /auth/password/change/status`. A rota autenticada reutiliza a mesma projeção
e policy, retorna `status: true|false` e inclui `Retry-After` somente quando o
status é falso. Ela não revela a causa, não consome o limite técnico específico
do `POST` e não substitui a validação feita no momento da alteração.

Detalhes de implementação e decisões estão no índice de
[alteração de senha](../change-password/index.md).
