# `google-login-account-linking-postgres.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/google-login-account-linking-postgres.integration-spec.ts`
- Categoria: integração
- Objetivo: comprovar com PostgreSQL real que o login Google não vincula
  automaticamente uma conta existente por e-mail e que a criação de conta só
  ocorre com e-mail verificado.
- Fora de escopo: controller HTTP, `GoogleStrategy`, OAuth real, Redis e emissão
  de tokens.

## Comportamentos comprovados

- E-mail verificado do Google igual ao de uma conta criada por senha é recusado
  com `AccountLinkRequiredError`; `auth_providers` da conta mantém somente
  `EMAIL`, nenhum provider `GOOGLE` é gravado e nenhum usuário novo é criado.
- Perfil sem e-mail verificado e googleId não vinculado é recusado com
  `GoogleEmailNotVerifiedError`, sem alterar a conta existente.
- E-mail verificado sem conta cria usuário `PENDING_PROFILE` com provider
  `GOOGLE`; chamadas seguintes com o mesmo googleId (e-mail não verificado ou
  ausente) retornam o mesmo usuário sem criar outro.

## Composição

- Componentes reais: PostgreSQL, migrations, `UserRepository`, `SignUpUseCase`,
  `CreateUserUseCase`, outbox, bcrypt e `OAuthCallbackUseCase`.
- Componentes mockados: `GenerateTokenUseCase` (emissão de tokens, que exigiria
  Redis e não faz parte do comportamento provado).

## Dependências de execução

| Dependência | Versão                        | Provisionamento      | Obrigatória |
| ----------- | ----------------------------- | -------------------- | ----------- |
| PostgreSQL  | 16-alpine                     | Testcontainers       | sim         |
| Docker      | compatível com Testcontainers | host local/runner CI | sim         |

- Docker: obrigatório.
- Rede externa: somente para obter a imagem quando ausente.
- Credenciais reais: não; container usa credenciais efêmeras.
- Portas: efêmeras atribuídas pelo Testcontainers.

## Isolamento e cleanup

Cada execução cria banco descartável; e-mails, googleIds e usernames são
sintéticos com UUID, e as contagens de usuários são comparadas por cenário.
`afterAll` encerra a conexão e remove o container.

## Execução

```bash
# Diagnóstico direcionado
npx jest --config ./test/jest-integration.json --runInBand google-login-account-linking-postgres.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests`.
- Falhas de ambiente conhecidas: Docker indisponível ou download da imagem
  bloqueado.

## Quando atualizar

Atualizar esta página quando mudarem `OAuthCallbackUseCase`, a política de
vínculo de providers, o schema de `users`/`auth_providers`, dependências, timeout
ou cleanup.
