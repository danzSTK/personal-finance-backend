---
area: notifications
feature: email-params-encryption
type: spec-decisions
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/182
related:
  - ./requirements.md
  - ./design.md
---

# Decisions - Parâmetros Sensíveis De E-mail Cifrados E Descartados

## DEC-001 - Criptografia Em Repouso + Descarte Terminal

Status: accepted

Decision:
Cifrar parâmetros sensíveis com AES-256-GCM antes de persistir e removê-los ao
atingir estado terminal. Supera a pendência DEC-019 de
`docs/specs/notifications/email-template-registry/specs/decisions.md`.

Alternatives rejected:
- Gerar o token no worker na hora do envio: o worker passaria a mutar
  `email_verification_challenges` (dono: `auth`) e um retry após envio bem
  sucedido invalidaria o primeiro e-mail.
- Guardar o token no Redis: o Redis de cache usa `allkeys-lru` e pode descartar o
  valor antes do envio; o Redis de filas não é armazenamento de dados de negócio.
- Só descartar no estado terminal: o valor continuaria em claro enquanto pendente,
  no WAL e em backups da janela.

## DEC-002 - Escrita Cifrada Atrás De Flag

Status: accepted

Decision:
A API só grava envelopes com `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_WRITE_ENABLED=true`,
ligada depois que o worker com dual-read estiver ativo.

Reason:
No deploy, API e worker sobem em momentos diferentes e a sobreposição com a versão
anterior é tolerada; um worker antigo enviaria o envelope como link quebrado.

## DEC-003 - AAD Ligado Ao Campo

Status: accepted

Decision:
O AAD do GCM inclui template, versão e nome do parâmetro, impedindo reaproveitar
um envelope em outro campo ou template.

## DEC-004 - Falha De Decifragem É Permanente

Status: accepted

Decision:
Sem chave ou com envelope inválido, a mensagem vira `FAILED_PERMANENT`. Repetir
não corrige chave errada; o usuário pode pedir reenvio, que gera token novo.
