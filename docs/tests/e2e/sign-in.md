# `sign-in.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/sign-in.e2e-spec.ts`
- Categoria: E2E de contrato HTTP.
- Objetivo: provar que `POST /auth/sign-in` valida o corpo com `LoginEmailDto`
  antes do Passport, responde `400 VALIDATION_ERROR` a tipos inválidos e mantém
  `401` genérico para credenciais incorretas.
- Fora de escopo: PostgreSQL, Redis, geração real de tokens, throttling.

## Comportamentos comprovados

- login válido retorna `200` e define os cookies `accessToken` e `refreshToken`;
- senha errada, conta inexistente e senha acima de 72 bytes UTF-8 retornam o mesmo
  `401 Invalid credentials`;
- `email` número/array/objeto/ausente e `password` objeto/número/ausente retornam
  `400` sem consultar o repositório de usuários nem chamar o alerta operacional;
- o `400` por `password` inválida é idêntico (exceto `timestamp`) exista ou não a
  conta;
- requisição sem corpo retorna `400`.

## Composição e dependências

Usa `AuthController`, `LocalAuthGuard`, `LocalStrategy`, `ValidateCredentialsUseCase`,
`BcryptHashService`, `ValidationPipe`, `AppExceptionFilter`
e Supertest reais. `IUserRepository` (`findCredentialsByEmail`), `SignInUseCase` e o alerta operacional
(`notify`) são mocks. Não usa Docker, rede ou credenciais reais.

## Isolamento e execução

A aplicação e os mocks são recriados por teste e fechados em `afterEach`; o hash
bcrypt usa custo baixo e dados sintéticos.

```bash
npm run test:e2e -- --runTestsByPath test/sign-in.e2e-spec.ts
npm run test:e2e
```

Job de CI: `Unit and E2E tests`.

## Quando atualizar

Atualizar quando `LoginEmailDto`, `LocalAuthGuard`, `LocalStrategy`, o contrato de
erro de validação ou o `401` do sign-in mudarem.
