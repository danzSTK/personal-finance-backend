---
area: auth
type: reference
status: current
---

# Throttling Auth

| Rota | Limit | TTL | Block duration | Variáveis |
|---|---:|---:|---:|---|
| `POST /auth/sign-up` | 10 | 10min | 30min | `THROTTLE_AUTH_SIGNUP_*` |
| `POST /auth/sign-in` | 5 | 1min | 10min | `THROTTLE_AUTH_SIGNIN_*` |
| `GET /auth/google` | 5 | 1min | 10min | `THROTTLE_AUTH_SIGNIN_*` (mesmo perfil do sign-in) |
| `POST /auth/refresh` | 5 | 60s | - | fixo no código |
| `POST /auth/email-verification/confirm` | 10 | 1min | - | fixo no código |
| `POST /auth/email-verification/resend` | 5 | 1min | - | fixo no código |

## Configuração

Os valores da tabela são os **defaults**. Sign-up, sign-in e `GET /auth/google` leem
limite, janela e bloqueio de `THROTTLE_AUTH_SIGNUP_*` / `THROTTLE_AUTH_SIGNIN_*`
(milissegundos, inteiros positivos; veja [configuração](../../configuration.md#rate-limiting)).
A rota declara o perfil com `@AuthThrottle('signin' | 'signup')` e o
`AuthThrottlerGuard` global aplica os valores resolvidos em `throttleConfig`;
os defaults vivem apenas em `AUTH_CONSTANTS.throttles`.

O contador é por IP (`request.ip`) e por rota. A chave depende de `trust proxy = 1`
e do proxy à frente da API entregar o IP do cliente como última entrada de
`X-Forwarded-For` (veja [Deploy](../../deploy.md#headers-obrigatórios) e
[Segurança](../../security/README.md#6-proteção-contra-abuso-de-recursos)).
