---
area: auth
type: flow
status: current
endpoint: POST /auth/sign-in
related:
  - ../concepts/cookie-based-auth.md
  - ../concepts/session-state.md
  - ../../integrations/auth/sign-in.md
---

# Sign-In

Login por e-mail e senha.

## Fluxo

1. `LocalAuthGuard` valida o corpo com `LoginEmailDto` antes do Passport, com as
   mesmas opções do `ValidationPipe` global (`whitelist`,
   `forbidNonWhitelisted`, `transform` e `createValidationException`), mas sem
   `enableImplicitConversion`: número, array ou objeto em `email`/`password` não
   são coagidos para string. Corpo inválido retorna `400 VALIDATION_ERROR` e
   nenhuma consulta de conta é feita.
2. `LocalStrategy` recebe o corpo já normalizado (e-mail com trim e minúsculas).
3. `ValidateCredentialsUseCase` valida usuário por e-mail.
4. Verifica existência do provider `EMAIL`.
5. Rejeita internamente entradas acima de 72 bytes UTF-8 e valida a senha.
6. Verifica que o usuário não está bloqueado.
7. `SignInUseCase` gera novo par de tokens.
8. Cria sessão no Redis.
9. Seta cookies HttpOnly.
10. Retorna perfil do usuário.

Falha de credenciais retorna `401 Unauthorized`. O mesmo contrato genérico é
mantido quando a entrada ultrapassa o limite em bytes: `LoginEmailDto` não aplica
`@IsPasswordWithinUtf8ByteLimit()`, para o limite não virar um canal distinto de
resposta.

Como a validação de formato ocorre antes de qualquer consulta, a resposta `400`
para corpo inválido é idêntica exista ou não a conta informada.
