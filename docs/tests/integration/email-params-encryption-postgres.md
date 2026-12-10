# `email-params-encryption-postgres.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/email-params-encryption-postgres.integration-spec.ts`
- Categoria: integração
- Objetivo: comprovar com PostgreSQL real que o parâmetro sensível
  `verification_url` de `email-verification:v1` é persistido cifrado, é decifrado
  só no envio e é descartado ao entrar em estado terminal, e que a migration de
  limpeza remove o valor de linhas terminais já existentes (issue #182, spec
  [`email-params-encryption`](../../specs/notifications/email-params-encryption/specs/requirements.md)).
- Fora de escopo: provider Brevo real, fila BullMQ, processors, outbox, Redis,
  controller HTTP e a leitura das variáveis de ambiente (coberta por testes
  unitários de configuração).

## Comportamentos comprovados

- Uma mensagem `PENDING` criada pela API guarda
  `verification_url` como envelope `enc:v1:k1:...`; o `jsonb` não contém `token=`
  nem o token bruto, e `first_name` permanece em claro.
- Linhas legadas em claro (inseridas diretamente, como as criadas por uma API
  anterior à #182) continuam legíveis pelo worker (shim `DB-COMPAT-005`).
- O envio de uma mensagem cifrada entrega ao provider a URL correta com o token
  decifrado, termina em `SENT` e remove `verification_url` de `template_params`,
  preservando os demais parâmetros.
- O envio de uma linha legada em claro também entrega a URL correta (dual-read) e
  remove `verification_url` ao terminar em `SENT`.
- Envelope adulterado resulta em `FAILED_PERMANENT` com
  `last_error_code = 'EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED'`, sem chamar o
  provider, e `verification_url` é removido da linha.
- Envelope com `keyId` desconhecido (`k9`) falha com o mesmo código, sem chamar o
  provider.
- Mensagem cancelada por `deliver_before` vencido termina em `CANCELED`, sem
  chamar o provider, e perde `verification_url`.
- Falha retentável do provider deixa a mensagem `FAILED_RETRYABLE` com o envelope
  ainda presente, para que o retry consiga decifrar.
- A migration `ScrubTerminalEmailMessageVerificationUrl1789500000000` remove
  `verification_url` das linhas `SENT`, `FAILED_PERMANENT` e `CANCELED`, preserva
  integralmente as linhas `PENDING`, `PROCESSING` e `FAILED_RETRYABLE` e os demais
  parâmetros, e não altera linhas terminais que não possuem a chave.
- A migration é idempotente (executar `up` duas vezes mantém o resultado) e seu
  `down` é no-op.

## Composição

- Componentes reais: PostgreSQL, todas as migrations, `EmailMessageRepository`,
  `CreateEmailVerificationMessageUseCase`, `SendEmailMessageUseCase`,
  `AesGcmEmailTemplateParamsCipher` (chave aleatória efêmera) e a migration de
  limpeza executada por `QueryRunner`.
- Componentes mockados: `MailService` (provider de e-mail, sem rede), o
  repositório de usuários (retorna um usuário sintético) e os objetos de
  configuração tipada de app e notifications.

## Dependências de execução

| Dependência | Versão                        | Provisionamento      | Obrigatória |
| ----------- | ----------------------------- | -------------------- | ----------- |
| PostgreSQL  | 16-alpine                     | Testcontainers       | sim         |
| Docker      | compatível com Testcontainers | host local/runner CI | sim         |

- Docker: obrigatório.
- Rede externa: somente para obter a imagem quando ausente.
- Credenciais reais: não; container usa credenciais efêmeras e a chave de
  cifragem é gerada em memória a cada execução.
- Portas: efêmeras atribuídas pelo Testcontainers.

## Isolamento e cleanup

Cada execução cria um banco descartável e aplica todas as migrations. Um
`beforeEach` apaga `email_messages` e recria o mock do provider, e os cenários
não dependem de ordem. Dados são sintéticos e nenhuma URL ou token é real.
`afterAll` encerra a conexão e remove o container.

## Execução

```bash
# Diagnóstico direcionado
npx jest --config ./test/jest-integration.json --runInBand email-params-encryption-postgres.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests`.
- Falhas de ambiente conhecidas: Docker indisponível ou download da imagem
  bloqueado.

## Quando atualizar

Atualizar esta página quando mudarem os parâmetros sensíveis do contrato de
templates, o formato do envelope, `CreateEmailVerificationMessageUseCase`,
`SendEmailMessageUseCase`, as transições terminais de `EmailMessage`, a migration
de limpeza, o schema de `email_messages`, dependências, timeout ou cleanup, e
quando o contract R2 do `DB-COMPAT-005` remover a leitura em claro.
