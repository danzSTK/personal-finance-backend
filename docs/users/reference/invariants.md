---
area: users
type: reference
status: current
---

# Invariantes de Users

## `firstName`

O primeiro nome é exibido na saudação (`first_name`) de e-mails transacionais enviados
a qualquer endereço informado no cadastro público. Por isso não pode ser texto livre
(issue #180).

- Aceita `null` (sem nome).
- Após `trim`, tem de 2 a 50 caracteres (`USER_FIRST_NAME_MIN_LENGTH` /
  `USER_FIRST_NAME_MAX_LENGTH`).
- Contém apenas letras Unicode e marcas combinantes (`\p{L}`, `\p{M}`), separadas por um
  único espaço, hífen ou apóstrofo (`'` ou `’`) — `USER_FIRST_NAME_REGEX`.
- As palavras `http`, `https` e `www` são rejeitadas.
- Aplicada de forma idêntica no DTO de cadastro (`RegisterDto`), no DTO de atualização
  de perfil (`UpdateUserProfileDto`), na entidade (`User.create` e
  `User.changerFirstName`, que lançam `InvalidUserError` / `INVALID_USER`) e no schema do
  contrato de parâmetros de todos os templates de e-mail (`first_name`).
- `User.reconstitute` **não** valida: contas anteriores à regra mantêm o valor
  persistido. Mudar o nome exige um valor válido (ou `null`).
- Dados legados fora da regra nunca chegam ao e-mail: a montagem dos parâmetros usa a
  saudação neutra `cliente` (`EMAIL_GREETING_FALLBACK_NAME`) e não define nome de
  destinatário. Sem `firstName`, usa a parte local do e-mail somente se ela também
  respeitar a regra; caso contrário, `cliente`.
- Login Google: o primeiro token do `displayName` só vira `firstName` se respeitar a
  regra; caso contrário a conta é criada sem `firstName` (`PENDING_PROFILE`) em vez de
  rejeitar o login.

## `lastName`

Apenas tamanho (2 a 255 caracteres). Não é usado em e-mails.
