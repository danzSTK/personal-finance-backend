---
area: auth
type: decision
status: current
related:
  - ../concepts/auth-provider.md
  - ../flows/sign-up.md
  - ../flows/google-login.md
  - ../flows/link-email-provider.md
  - ../../specs/auth/google-login-account-linking/specs/decisions.md
---

# Não Vincular Providers Automaticamente

## Decisão

Nenhum fluxo de entrada vincula conta existente automaticamente.

- Cadastro por credenciais: se o e-mail já existir, `POST /auth/sign-up` retorna `409 Conflict`.
- Login Google (`GET /auth/google/callback`): se o `googleId` não está vinculado e o
  e-mail verificado do Google já pertence a uma conta, em qualquer status, o login é
  recusado com redirect `account_link_required`. Só o fluxo autenticado
  `GET /auth/providers/link/google` adiciona o provider `GOOGLE` a conta existente.

O e-mail do perfil Google só é usado quando vem verificado (`verified === true`);
sem isso o login é recusado com `google_email_not_verified`.

## Motivos

- Evita vínculo implícito de identidades.
- Torna o consentimento do usuário explícito.
- Centraliza vínculo em rotas dedicadas, onde a autoridade é a sessão do usuário.
- Status `ACTIVE` prova que o dono da caixa de entrada confirmou o e-mail, não que
  foi ele quem definiu a senha da conta; vincular por e-mail entregaria a conta a
  quem não a criou. Vincular automaticamente quando a conta está `ACTIVE` foi
  descartado por esse motivo.
- Conta com e-mail já usado precisa ser acessada pelo método original antes de
  receber um novo provider.

## Fluxos Dedicados

- [Google login](../flows/google-login.md)
- [Link EMAIL provider](../flows/link-email-provider.md)
- [Link GOOGLE provider](../flows/link-google-provider.md)
