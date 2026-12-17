---
area: notifications
feature: email-params-encryption
type: spec-requirements
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/182
related:
  - ../../email-template-registry/specs/decisions.md
  - ../../../../notifications/email-templates/email-verification.md
  - ../../../../architecture/compatibility.md
  - ../../../../security/README.md
---

# Requirements - Parâmetros Sensíveis De E-mail Cifrados E Descartados

## Estado De Aprovação

Abordagem aprovada pelo responsável pelo produto em 2026-12-10: criptografia em
repouso do parâmetro sensível (opção D) + descarte ao atingir estado terminal
(opção C). Resolve a pendência DEC-019 da spec `email-template-registry`.

## Objetivo

Nenhum token de verificação utilizável fica em claro em
`email_messages.template_params`, e nenhum valor sensível permanece persistido
depois que a mensagem termina.

## Contexto

`CreateEmailVerificationMessageUseCase` grava `verification_url` (link com o token
bruto) em `email_messages.template_params` (`jsonb`). O worker lê esse valor para
montar o e-mail. As linhas nunca são apagadas, então dumps, backups ou acesso de
leitura ao PostgreSQL expõem tokens válidos, anulando o `token_hash` de
`email_verification_challenges`.

## Em Escopo

- Classificar por template quais parâmetros são sensíveis (hoje:
  `email-verification` v1 `verification_url`).
- Cifrar parâmetros sensíveis antes de persistir e decifrar só no worker, na hora
  do envio.
- Remover parâmetros sensíveis ao entrar em estado terminal (`SENT`,
  `FAILED_PERMANENT`, `CANCELED`).
- Limpar parâmetros sensíveis já persistidos em linhas terminais.
- Rollout compatível (expand → migrate → contract) entre API e worker, sem flag
  de ativação (DEC-005).

## Fora De Escopo

- Mudar o fluxo de challenge, o formato do token ou o template do e-mail.
- O que o provedor (Brevo) armazena depois de receber os parâmetros.
- Rotação automática de chave.

## Regras

- RN-01: THE SYSTEM SHALL persistir todo parâmetro sensível como envelope cifrado versionado (AES-256-GCM, com id de
  chave), nunca o valor em claro.
- RN-02: O worker SHALL aceitar tanto envelope cifrado quanto valor legado em claro
  (dual-read) enquanto o shim estiver ativo.
- RN-03: WHEN uma mensagem entra em estado terminal, THE SYSTEM SHALL remover os
  parâmetros sensíveis de `template_params` na mesma escrita da transição.
- RN-04: Linhas já terminais com parâmetro sensível SHALL ser limpas por migration
  de dados.
- RN-05: Falha ao decifrar (chave ausente, chave desconhecida, envelope adulterado)
  SHALL encerrar a mensagem como falha permanente com código estável, sem enviar,
  sem registrar valor sensível em log e sem retry infinito.
- RN-06: Nenhum log, erro, outbox, job BullMQ ou resposta HTTP SHALL conter o valor
  em claro nem o envelope.
- RN-07: A chave é lida só via `ConfigService`. API e worker não sobem sem chave
  válida (32 bytes em base64); a criptografia é sempre ativa (DEC-005).

## Critérios De Aceitação

- [x] Após criar a mensagem de verificação,
  `template_params.verification_url` no PostgreSQL não contém `token=`.
- [x] O worker envia ao provedor o link correto a partir do envelope cifrado e a
  partir de valor legado em claro.
- [x] Após `SENT`, `CANCELED` ou `FAILED_PERMANENT`, `template_params` não contém
  `verification_url`.
- [x] Envelope adulterado ou chave errada → `FAILED_PERMANENT` com código estável,
  sem envio.
- [x] Migration remove `verification_url` de linhas terminais existentes.
- [x] Testes de integração com PostgreSQL real comprovam os itens acima.
- [x] API e worker falham no boot sem `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY` válida.
