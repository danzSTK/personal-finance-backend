---
area: auth
type: flow
status: current
last_reviewed: 2026-12-10
related:
  - ../README.md
  - ../decisions/local-password-confirmation.md
  - ../components/sign-up-form.md
  - ../decisions/profile-and-google-start-guards.md
  - ../../specs/auth/auth-error-contract-v2/specs/requirements.md
---

# Criar conta por credenciais

## Entrada e fluxo

Em `/sign-up`, o usuário informa username, email, senha, confirmação e nomes
opcionais. O formulário valida em tempo real, monta DTO sem confirmação e cria
a conta. A mutation consulta `GET /users/me` após o sucesso para obter o estado
canônico e preencher auth/cache.

Contas por credenciais normalmente retornam
`PENDING_EMAIL_VERIFICATION`; `resolvePostAuthRoute` encaminha para
`/email-verification-pending`. Falhas preservam os dados e aplicam field errors.
`VALIDATION_ERROR`, `USER_EMAIL_ALREADY_EXISTS` e `USERNAME_ALREADY_EXISTS`
orientam correção nos respectivos campos; falhas desconhecidas não expõem a
mensagem bruta.

## Validação de nomes e username

`signUpSchema` espelha o contrato do backend ([DEC-AUTH-016](../decisions/profile-and-google-start-guards.md)):

| Campo | Regra |
| --- | --- |
| `firstName` (opcional) | `trim`, 2–50 caracteres e a mesma regex do backend (letras/marcas Unicode; palavras separadas por **um** espaço, hífen, `'` ou `’`; sem as palavras `http`, `https` ou `www`). Erro: "Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres". Mesmo schema de `/settings/account`. |
| `lastName` (opcional) | 2–255 caracteres (inalterado). |
| `userName` | 3–50 caracteres, apenas letras, números, `_` e `-`. |

O `400 VALIDATION_ERROR` do servidor continua aplicado aos campos como rede de segurança.

## Google

"Continuar com Google" (`SocialButton`) fica desabilitado após o clique; ver [oauth-google](./oauth-google.md).

## Backend consumido

| Operação | Autenticação | Contrato relevante | Efeito/cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `POST /auth/sign-up` | Público; define cookies HttpOnly | `userName` (3–50, `[a-zA-Z0-9_-]`), email, password e nomes opcionais (`firstName` 2–50 com regex própria; `lastName` 2–255) | cria conta/sessão e dispara email | validação/conflito: corrigir campos | `backend/docs/integrations/auth/sign-up.md` |
| `GET /users/me` | cookie `accessToken` | perfil completo e status | preenche Zustand/query | 401: sessão não concluída | `backend/docs/integrations/auth/get-me.md` |

O sucesso não afirma entrega do email; apenas a criação e o estado retornado.
