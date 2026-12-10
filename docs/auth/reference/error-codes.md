---
area: auth
type: reference
status: current
related:
  - ../flows/google-login.md
  - ../flows/link-google-provider.md
  - ../flows/refresh-token-rotation.md
  - ../../specs/auth/google-login-account-linking/specs/requirements.md
---

# Erros e Redirects Auth

## HTTP

| Cenário                                                                                                                                                     |                                                                                               Status |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------: |
| DTO inválido                                                                                                                                                |                                                                                                `400` |
| Credenciais inválidas                                                                                                                                       |                                                                                                `401` |
| Refresh token sem sessão Redis (logout, revogada ou expirada; `INVALID_REFRESH_TOKEN`)                                                                      |                                                                                                `401` |
| Refresh token já rotacionado reapresentado (`POTENTIAL_SESSION_HIJACKING`; revoga todas as sessões)                                                         |                                                                                                `401` |
| E-mail ou username duplicado                                                                                                                                |                                                                                                `409` |
| Provider já vinculado ou em conflito                                                                                                                        |                                                                                                `409` |
| E-mail pendente tentando acessar recurso bloqueado, vincular provider ou trocar senha (`EMAIL_VERIFICATION_REQUIRED`)                                       |                                                                                                `403` |
| Login Google com e-mail já cadastrado (`ACCOUNT_LINK_REQUIRED`; vira redirect no callback)                                                                  |                                                                                                `409` |
| Login Google sem e-mail verificado (`GOOGLE_EMAIL_NOT_VERIFIED`; vira redirect no callback)                                                                 |                                                                                                `403` |
| `state` OAuth Google ausente/inválido/expirado/reutilizado, cookie de navegador ausente ou divergente, ou (vínculo) sessão diferente da que iniciou o fluxo | redirect `302` (login: `google_oauth_failed`; vínculo: `missing_state`/`invalid_state`), nunca `500` |
| Falha na troca do código OAuth Google (login ou vínculo)                                                                                                    |                                                  redirect `302` (`google_oauth_failed`), nunca `500` |
| Token de verificação inválido                                                                                                                               |                                                                                                `400` |
| Token de verificação expirado                                                                                                                               |                                                                                                `410` |
| Cooldown/limite/mutação concorrente do reenvio de verificação                                                                                               |                                                                                `429` + `Retry-After` |
| Estado Redis do reenvio de verificação indisponível                                                                                                         |                                                                                                `503` |
| Senha atual incorreta (`CURRENT_PASSWORD_INVALID`)                                                                                                          |                                                                                                `403` |
| Provider local ausente (`PASSWORD_CHANGE_EMAIL_PROVIDER_REQUIRED`)                                                                                          |                                                                                                `409` |
| Nova senha igual (`NEW_PASSWORD_MUST_DIFFER`)                                                                                                               |                                                                                                `400` |
| Bloqueio/cooldown/limite diário/mutação concorrente/custo                                                                                                   |                                                                                `429` + `Retry-After` |
| Estado Redis da alteração de senha indisponível                                                                                                             |                                                                                                `503` |
| Senha acima de 72 bytes em fluxo HTTP de criação/alteração (`VALIDATION_ERROR`)                                                                             |                                                                                                `400` |

`PASSWORD_BYTE_LIMIT_EXCEEDED` é a defesa interna do serviço de hash. Nos
fluxos HTTP normais de criação e alteração, o DTO responde antes com
`VALIDATION_ERROR`; no login, a estratégia preserva o `401` genérico.

Respostas `429` da alteração de senha e do reenvio de verificação expõem o mesmo valor inteiro no header
`Retry-After` e em `details.retryAfterSeconds`.

No vínculo EMAIL, provider já existente na própria conta usa
`AUTH_PROVIDER_ALREADY_LINKED`; conflito com outra conta ou corrida da constraint
usa `AUTH_PROVIDER_LINKED_TO_ANOTHER_USER`.

## Login Google

O callback `GET /auth/google/callback` não devolve JSON de erro: recusas viram
`302` para `${FRONTEND_URL}/auth/callback?error=<code>`, sem cookies de sessão (pode haver `Set-Cookie` apenas para expirar o cookie de `state`).

| Código de redirect          | Erro interno                                | Quando                                                                                                                                                                                                 |
| --------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `account_link_required`     | `ACCOUNT_LINK_REQUIRED`                     | `googleId` não vinculado e e-mail verificado já pertence a uma conta (qualquer status)                                                                                                                 |
| `google_email_not_verified` | `GOOGLE_EMAIL_NOT_VERIFIED`                 | `googleId` não vinculado e o perfil não traz e-mail com `verified === true`                                                                                                                            |
| `google_oauth_failed`       | — (falha OAuth do Passport, não de domínio) | `state`/cookie de navegador ausente, divergente, expirado ou reutilizado; ou troca do código OAuth rejeitada (código inválido/expirado/reutilizado, consentimento negado, falha ao falar com o Google) |

Erros não mapeados (ex.: indisponibilidade do banco) seguem o tratamento global.
`google_oauth_failed` não: vira redirect, sem `500` e sem alerta `CRITICAL`.

## Link Google

Redirects do callback:

- Sucesso: `${FRONTEND_URL}/auth/link?success=google`
- Erro: `${FRONTEND_URL}/auth/link?error=<errorCode>`

Erros conhecidos:

- `missing_state`: callback do vínculo sem `state`;
- `invalid_state`: `state` desconhecido, expirado ou reutilizado, cookie de navegador ausente ou divergente, ou sessão diferente da que iniciou o vínculo (ou sem sessão);
- `google_provider_conflict`;
- `google_oauth_failed` (troca do código OAuth falhou; sem `500`).
