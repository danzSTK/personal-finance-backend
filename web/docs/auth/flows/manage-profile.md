---
area: auth
type: flow
status: current
last_reviewed: 2026-12-10
related:
  - ../README.md
  - ../decisions/separate-profile-operations.md
  - ../components/profile-editor.md
  - ../decisions/profile-and-google-start-guards.md
  - ../../specs/auth/auth-error-contract-v2/specs/requirements.md
---

# Gerenciar perfil, username e avatar

`/settings/account` carrega `GET /users/me`. Nomes e username têm formulários
separados; availability é feedback preventivo e 409 continua autoridade. Avatar
passa por seleção/câmera, crop e validação antes do multipart. Remoção é
idempotente. Sucessos atualizam store/query imediatamente e invalidam perfil.

Perfil trata `USER_UPDATE_INPUT_VOID`/`INVALID_USER`; username trata
`INVALID_USERNAME_FORMAT`/`USERNAME_ALREADY_EXISTS`; avatar trata tamanho,
payload, formato, imagem inválida e upload indisponível pelos códigos centrais.

## Validação de nomes

`updateProfileSchema` usa o mesmo schema de `firstName` do cadastro: `trim`, 2–50
caracteres e a regex do backend (letras/marcas Unicode; palavras separadas por um
espaço, hífen, `'` ou `’`; sem `http`, `https` ou `www`), com o erro de campo
"Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres". `lastName`
continua em 2–255. Contas antigas podem ter `firstName` inválido e continuam
funcionando; ao salvar o perfil, o schema valida o formulário inteiro e mostra o
erro de campo até o usuário corrigir o nome. O `400 VALIDATION_ERROR` do servidor
segue aplicado ao campo como rede de segurança
([DEC-AUTH-016](../decisions/profile-and-google-start-guards.md)). O username
(`updateUsernameSchema`, `PUT /users/me/username`) não muda.

## Backend consumido

| Operação | Autenticação | Contrato relevante | Efeito/cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `GET /users/me` | cookie | perfil + `avatarUrl` | fonte da página/shell | alert/retry | `backend/docs/integrations/auth/get-me.md` |
| `PATCH /users/me` | cookie | somente nomes alterados; `firstName` 2–50 com regex do backend, `lastName` 2–255 | substitui perfil em cache/store | field errors (`VALIDATION_ERROR`) | `backend/docs/integrations/users/update-user-profile.md` |
| `GET /users/usernames/:username/availability` | cookie | boolean de disponibilidade | query curta | permitir nova checagem | `backend/docs/integrations/users/update-username.md` |
| `PUT /users/me/username` | cookie | username | substitui perfil | 409/formato/429 | mesma fonte |
| `PUT /users/me/avatar` | cookie multipart | file até 5 MB | atualiza `avatarUrl` | tamanho/formato/processamento | `backend/docs/integrations/users/update-user-avatar.md` |
| `DELETE /users/me/avatar` | cookie | sem body, idempotente | define avatar null | 429/401 | `backend/docs/integrations/users/remove-user-avatar.md` |
