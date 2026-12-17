# `auth-throttle.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/auth-throttle.e2e-spec.ts`
- Categoria: E2E de contrato HTTP.
- Objetivo: provar que as variáveis `THROTTLE_AUTH_SIGNIN_*` e
  `THROTTLE_AUTH_SIGNUP_*` são efetivas em `POST /auth/sign-in` e
  `POST /auth/sign-up`, e que sem elas vale o default de `AUTH_CONSTANTS.throttles`.
- Fora de escopo: Redis (storage do throttler em produção), `trust proxy`,
  `GET /auth/google`, limites das demais rotas.

## Comportamentos comprovados

- com `THROTTLE_AUTH_SIGNIN_LIMIT=1`, a primeira tentativa inválida responde `401`
  e a segunda `429` com `Retry-After`;
- sem variáveis, `sign-in` aceita exatamente 5 tentativas (`401`) e a sexta é `429`;
- com `THROTTLE_AUTH_SIGNUP_LIMIT=2`, a terceira tentativa responde `429`;
- sem variáveis, `sign-up` aceita 10 tentativas (`400`) e a décima primeira é `429`;
- os contadores de sign-in e sign-up são independentes.

O `AuthThrottlerGuard` roda antes do `ValidationPipe`, por isso uma tentativa com corpo
inválido já consome a cota do sign-up.

## Composição

- Componentes reais: `AuthController`, `AuthThrottlerGuard` (como `APP_GUARD`),
  `ThrottlerModule` com storage em memória, `throttleConfig` calculado a partir de
  `process.env`, `LocalAuthGuard`/`LocalStrategy`, `ValidationPipe`,
  `AppExceptionFilter` e Supertest.
- Componentes mockados: repositório de usuários, use cases de auth e alerta operacional.

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| nenhuma     | -      | -               | -           |

- Docker: não.
- Rede externa: não.
- Credenciais reais: não.
- Portas: efêmeras do Supertest.

## Isolamento e cleanup

Cada teste remove as variáveis `THROTTLE_AUTH_*` do ambiente antes de começar,
sobe uma aplicação nova com storage em memória próprio e a fecha em `afterEach`
(o que limpa os timers do storage); o `afterAll` restaura o ambiente original.

## Execução

```bash
npm run test:e2e -- --runTestsByPath test/auth-throttle.e2e-spec.ts
npm run test:e2e
```

- Job de CI: `Unit and E2E tests`.

## Quando atualizar

Atualizar quando `AuthThrottlerGuard`, `throttle.config.ts`, `AUTH_CONSTANTS.throttles`
ou os perfis `@AuthThrottle` mudarem.
