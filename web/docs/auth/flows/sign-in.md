---
area: auth
type: flow
status: current
last_reviewed: 2026-12-24
related:
  - ../README.md
  - ../decisions/session-by-http-only-cookie.md
  - ../components/sign-in-form.md
  - ./oauth-google.md
  - ../decisions/sign-in-notice-and-security-session-end.md
  - ../../specs/auth/auth-error-contract-v2/specs/requirements.md
---

# Entrar com email e senha

## Entrada e pré-condições

As rotas `/sign-in` e o alias `/login` são públicas. O usuário informa email e
senha; o schema valida email e apenas exige que a senha não esteja vazia, sem
revelar política de criação.

## Fluxo

1. `SignInForm` valida com React Hook Form/Zod e desabilita submit inválido ou
   pendente.
2. `useSignIn` cria a sessão e consulta o perfil atual.
3. O usuário entra no store/cache e recebe feedback de sucesso.
4. `PublicRoute` conclui o login: leva status pendente à verificação; caso
   contrário, à página que a pessoa pediu (`location.state.from`, com query e hash)
   ou a `/dashboard`. A navegação fica no guard porque o formulário é desmontado
   assim que a sessão entra no store.

## Aviso inline

Quando há um `SignInNotice` pendente (recusa do callback Google ou sessão encerrada
por segurança), `SignInForm` o consome uma única vez na montagem e o mostra
acima do formulário (`SignInNoticeAlert`, dispensável por "Fechar aviso"; enviar o
formulário também o remove). Os avisos e a copy estão em
[oauth-google](./oauth-google.md) e [session-lifecycle](./session-lifecycle.md)
([DEC-AUTH-015](../decisions/sign-in-notice-and-security-session-end.md)).

## Erros

Credenciais incorretas usam copy genérica. `400 VALIDATION_ERROR` (corpo com tipos
inválidos, e-mail malformado ou campos ausentes) aplica `details.fields` em
`email`/`password` sem limpar os valores; o `ApiErrorAlert` só aparece quando
nenhum campo mapeado recebeu erro. O DTO enviado contém somente `email` e
`password` (o backend rejeita propriedades extras com `400`). Rede/servidor aparecem em `ApiErrorAlert`.
`VALIDATION_ERROR` corrige campos; `UNAUTHORIZED` permanece genérico para não
confirmar qual credencial falhou.

## Backend consumido

| Operação | Autenticação | Contrato relevante | Efeito/cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `POST /auth/sign-in` | Público; define cookies HttpOnly | `{email,password}` (somente) | cria sessão | `401`: copy genérica; `400 VALIDATION_ERROR`: erro de campo; rede: tentar manualmente | `../docs/integrations/auth/sign-in.md` |
| `GET /users/me` | cookie `accessToken` | perfil e `status` | preenche Zustand e query `user` | 401: fluxo central de sessão | `../docs/integrations/auth/get-me.md` |

Senhas e cookies nunca entram em URL, logs ou storage legível por JavaScript.
