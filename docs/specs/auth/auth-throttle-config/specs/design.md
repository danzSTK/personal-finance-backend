---
area: auth
feature: auth-throttle-config
type: spec-design
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/183
related:
  - ./requirements.md
  - ./decisions.md
  - ./tasks.md
---

# Design - Limites De Autenticação Configuráveis

## Visão Geral

```mermaid
flowchart LR
  ENV["THROTTLE_AUTH_*\n(ms)"] --> CFG["throttle.config.ts\nresolveAuthThrottleProfile"]
  CST["AUTH_CONSTANTS.throttles\n(defaults)"] --> CFG
  CFG --> GUARD["AuthThrottlerGuard\n(APP_GUARD, 4º)"]
  DEC["@AuthThrottle('signin' | 'signup')"] --> GUARD
  GUARD --> ST[("Redis\nThrottlerStorageRedisService")]
```

## Componentes

- `AUTH_CONSTANTS.throttles` (`api/src/common/models/constants/auth.constants.ts`):
  única fonte dos defaults de `signin` e `signup`.
- `api/src/config/throttle.config.ts`: `auth.signin` e `auth.signup` passam a ter
  `ttl`, `limit` e `blockDuration` sempre numéricos. Cada campo lê
  `THROTTLE_AUTH_<PERFIL>_TTL|LIMIT|BLOCKED_TTL`; valor **ausente** cai no default de
  `AUTH_CONSTANTS`. Valor inválido não chega aqui: o Joi o rejeita no boot.
- `api/src/config/throttle-env.schema.ts` (`throttleEnvSchema`, espalhado em `config.module.ts`
  como os demais `*-env.schema.ts`): `THROTTLE_AUTH_*` como `Joi.number().integer().positive().optional()`
  (sem default; o default vive nas constantes) e `THROTTLE_DEFAULT_*` com os defaults de sempre.
- `api/src/common/decorators/auth-throttle-profile.decorator.ts`: `@AuthThrottle(perfil)`
  grava o perfil como metadata da rota. `AuthThrottleProfile` é `keyof AUTH_CONSTANTS.throttles`.
- `api/src/shared/guards/auth-throttler.guard.ts`: `AuthThrottlerGuard extends ThrottlerGuard`,
  registrado como `APP_GUARD` no lugar do `ThrottlerGuard`. Em `handleRequest`, se a rota
  tem perfil e o throttler é o `default` (`DEFAULT_THROTTLER_NAME`), substitui `ttl`, `limit` e `blockDuration` pelos de `throttleConfig.auth[perfil]`
  e delega ao `super`. Sem perfil, ou em throttlers de outro nome, comportamento idêntico ao original.
- `AuthController`: `sign-up` usa `@AuthThrottle('signup')`; `sign-in` e `GET /auth/google`
  usam `@AuthThrottle('signin')`. Os `@Throttle` de `refresh` e verificação de e-mail ficam.

## Unidades

Todos os valores são milissegundos (`@nestjs/throttler` v6: `ttl` e `blockDuration` em ms).
`LIMIT` é o número de requisições por janela.

## Chave Do Contador

Inalterada: `sha256(Classe-handler-throttler-IP)`. Sign-in e `GET /auth/google` dividem a
configuração, não o contador.

## Documentação De Proxy

`docs/deploy.md` passa a prescrever, para `trust proxy = 1` (a API usa a última entrada de
`X-Forwarded-For`):

- proxy imediatamente à frente da API: `proxy_set_header X-Forwarded-For $remote_addr;`
  (sobrescrever);
- com CDN/proxy antes dele: `set_real_ip_from <faixas oficiais>` + `real_ip_header
  <header do CDN>` antes do `proxy_set_header`, de modo que `$remote_addr` seja o cliente.

`docs/security/README.md` registra a dependência topológica.

## Testes

- `auth-throttler.guard.spec.ts` (unitário): o storage recebe os valores configurados para
  `signin` e `signup`, os defaults quando a config os iguala, e rotas sem perfil não mudam.
- `throttle.config.spec.ts` (unitário): defaults quando ausente e leitura por perfil/campo.
- `throttle-env.schema.spec.ts` (unitário): `0`, `-1`, `1.5`, `abc` e vazio são rejeitados; `'5'` e ausente passam.
- `api/test/auth-throttle.e2e-spec.ts` (E2E, sem infraestrutura): `limit=1` ⇒ `429` na
  segunda tentativa de sign-in; `limit=2` ⇒ `429` na terceira de sign-up; fronteira exata dos
  defaults (5 e 10) sem variáveis; contadores independentes.
