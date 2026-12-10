---
area: auth
type: concept
status: current
related:
  - ../flows/google-login.md
  - ../flows/link-email-provider.md
  - ../flows/link-google-provider.md
  - ../decisions/no-automatic-provider-link.md
  - ../../specs/auth/google-login-account-linking/specs/requirements.md
---

# Auth Provider

O usuário pode possuir múltiplos provedores de autenticação.

Provedores suportados:

- `EMAIL`: credenciais por senha para o e-mail principal de `users.email`.
- `GOOGLE`: OAuth 2.0 com Google.

As regras de vínculo vivem no domínio de usuário:

- `User.addAuthProvider`;
- `User.hasAuthProvider`;
- `User.getCredentialsAuthProvider`.

O hash de senha do provider `EMAIL` não é carregado em leituras comuns do usuário nem gravado no cache Redis; a
validação de credenciais e a troca de senha o leem por caminhos dedicados do repositório
(`findCredentialsByEmail`, `findByIdWithCredentialsForUpdate`). Ver
[Hash de senha e cache de usuário](../../users/reference/credentials-and-cache.md).

Nenhum fluxo de entrada vincula automaticamente uma conta existente: nem o cadastro por credenciais nem o login Google. O login Google só autentica a conta que já possui o `googleId` vinculado ou cria uma conta nova; e-mail já cadastrado é recusado (`account_link_required`). Vínculos entre providers acontecem por fluxos autenticados e explícitos em `/auth/providers/link/*`, que exigem e-mail verificado.

O provider `EMAIL` não cria uma identidade alternativa: seu `provider_user_id`
deve ser igual ao e-mail principal da conta. Troca de e-mail pertence a um fluxo
centralizado futuro.
