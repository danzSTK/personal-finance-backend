---
area: auth
feature: auth-throttle-config
type: spec-requirements
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/183
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../auth/reference/throttling.md
  - ../../../../configuration.md
  - ../../../../deploy.md
  - ../../../../security/README.md
---

# Requirements - Limites De Autenticação Configuráveis E Documentação De Proxy

## Estado De Aprovação

Design aprovado pelo responsável pelo produto. Cobre a issue #183.

## Contexto

- `.env.exemple` e `docs/configuration.md` documentavam `THROTTLE_AUTH_SIGNIN_*` e
  `THROTTLE_AUTH_SIGNUP_*` como ajustáveis, e o Joi as validava, mas nenhum código
  consumia `throttleConfig.auth`: `auth.controller.ts` usava valores fixos de
  `AUTH_CONSTANTS.throttles`. Alterar a variável não mudava o limite.
- `docs/deploy.md` orientava `X-Forwarded-For $proxy_add_x_forwarded_for`. Com
  `trust proxy = 1` a API usa a última entrada do header; atrás de CDN essa entrada
  é o IP da borda, e clientes distintos passam a dividir o mesmo bucket de rate limit
  (e a sessão registra IP/geolocalização da borda).

## Requisitos

- **R1.** `THROTTLE_AUTH_SIGNIN_TTL|LIMIT|BLOCKED_TTL` determinam janela, limite e
  bloqueio de `POST /auth/sign-in` e de `GET /auth/google` (mesmo perfil de hoje).
- **R2.** `THROTTLE_AUTH_SIGNUP_TTL|LIMIT|BLOCKED_TTL` determinam janela, limite e
  bloqueio de `POST /auth/sign-up`.
- **R3.** Variável ausente (ou inválida em runtime) mantém o valor atual:
  sign-in `60000 / 5 / 600000`, sign-up `600000 / 10 / 1800000`, em milissegundos.
  Os defaults existem em um único lugar (`AUTH_CONSTANTS.throttles`).
- **R4.** O Joi continua validando as variáveis, agora como inteiros positivos.
- **R5.** A ordem global de guards (`OriginGuard` → `JwtAuthGuard` →
  `EmailVerificationStatusGuard` → throttler), o storage Redis, a chave do contador e os
  limites das demais rotas não mudam.
- **R6.** Testes provam que o valor configurado é aplicado (`limit=1` ⇒ segunda
  tentativa inválida de sign-in recebe `429`) e que o default continua valendo
  (fronteira exata), para sign-in e sign-up.
- **R7.** `docs/deploy.md` descreve o proxy imediatamente à frente da API
  sobrescrevendo `X-Forwarded-For` com o IP do cliente, o uso de `real_ip` quando há
  CDN/proxy à frente e a nota correta sobre qual IP a aplicação enxerga, sem expor
  configuração real de ambiente.
- **R8.** `docs/security/README.md` registra que rate limit e IP/geolocalização de
  sessão dependem da topologia de proxies e de `trust proxy`.
- **R9.** `.env.exemple` e `docs/configuration.md` descrevem as variáveis como
  efetivas, com defaults e unidade (milissegundos) reais.

## Não Objetivos

- Alterar os `@Throttle` de `refresh`, `email-verification/confirm` e
  `email-verification/resend`.
- Alterar `trust proxy` ou o bootstrap.
