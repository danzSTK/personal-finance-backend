# `sign-up-first-name.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/sign-up-first-name.e2e-spec.ts`
- Categoria: E2E de contrato HTTP.
- Objetivo: provar que `POST /auth/sign-up` rejeita `firstName` fora da allowlist
  (issue #180) com `400 VALIDATION_ERROR` antes de chegar ao caso de uso.
- Fora de escopo: PostgreSQL, Redis, geração real de tokens, envio de e-mail e
  throttling.

## Comportamentos comprovados

- `firstName` com URL, marcação HTML, quebra de linha ou dígitos retorna `400
VALIDATION_ERROR` e não chama `SignUpUseCase`;
- `firstName` com acento é aceito (`201`) e repassado aparado ao caso de uso;
- `firstName` continua opcional.

## Composição e dependências

Usa `AuthController`, `ValidationPipe`, `AppExceptionFilter` e Supertest reais.
`SignUpUseCase` e as demais dependências do controller são mocks. Não usa Docker,
rede ou credenciais reais.

## Isolamento e execução

Aplicação e mocks são recriados por teste e fechados em `afterEach`.

```bash
npm run test:e2e -- --runTestsByPath test/sign-up-first-name.e2e-spec.ts
npm run test:e2e
```

Job de CI: `Unit and E2E tests`.

## Quando atualizar

Atualizar quando `RegisterDto`, a allowlist de `firstName`, o contrato de erro de
validação ou a rota `POST /auth/sign-up` mudarem.
