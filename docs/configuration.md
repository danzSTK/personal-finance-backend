---
area: platform
type: reference
status: current
last_reviewed: 2026-12-17
related:
  - ./getting-started.md
  - ./deploy.md
  - ./platform/workers/README.md
  - ./platform/observability/README.md
  - ./specs/notifications/email-params-encryption/specs/design.md
  - ./architecture/compatibility.md
---

# Configuração por variáveis de ambiente

Esta é a referência das variáveis de ambiente do Danfy Backend. O arquivo [`.env.exemple`](../.env.exemple) contém valores locais seguros e a união das configurações da API e do worker.

O schema Joi em [`api/src/config/config.module.ts`](../api/src/config/config.module.ts) é a fonte de verdade para validação, defaults e requisitos condicionais. Duas variáveis operacionais ficam fora dele:

- `APP_VERSION`, interpretada pelo Docker Compose antes do bootstrap do NestJS;
- `WORKER_INSTANCE_ID`, lida diretamente pelo worker e substituída pelo hostname quando ausente.

## Como interpretar as tabelas

| Regra       | Significado                                                                       |
| ----------- | --------------------------------------------------------------------------------- |
| Obrigatória | precisa de um valor válido; o processo não inicia sem ela                         |
| Condicional | passa a ser obrigatória somente quando a condição informada é verdadeira          |
| Default     | pode ser omitida; o schema Joi aplica o valor documentado                         |
| Opcional    | pode ser omitida e não recebe default do Joi                                      |
| Operacional | é consumida pelo Compose ou diretamente pelo runtime, fora da validação principal |

No desenvolvimento local, um único `.env` contém todas as seções. Em ambientes com secrets separados:

- API: variáveis compartilhadas mais as variáveis somente API;
- worker: variáveis compartilhadas mais as variáveis somente worker;
- `PROCESS_ROLE` deve ser `api` ou `worker` conforme o processo;
- `APP_VERSION` pertence à orquestração da imagem, não ao código da aplicação.

## Orquestração

| Variável       | Regra       | Default | Uso                                                         |
| -------------- | ----------- | ------- | ----------------------------------------------------------- |
| `APP_VERSION`  | Operacional | —       | tag/versão da imagem exigida pelo Docker Compose            |
| `PROCESS_ROLE` | Default     | `api`   | seleciona o bootstrap e a validação condicional do processo |

O serviço Compose do worker e os scripts `start:worker:*` definem `PROCESS_ROLE=worker`. Não reutilize `api` para iniciar um consumidor.

## Compartilhadas entre API e worker

### PostgreSQL

| Variável            | Regra       | Default | Uso                                                  |
| ------------------- | ----------- | ------- | ---------------------------------------------------- |
| `POSTGRES_HOST`     | Obrigatória | —       | host do PostgreSQL                                   |
| `POSTGRES_PORT`     | Obrigatória | —       | porta do PostgreSQL                                  |
| `POSTGRES_USER`     | Obrigatória | —       | usuário da conexão                                   |
| `POSTGRES_PASSWORD` | Obrigatória | —       | senha da conexão                                     |
| `POSTGRES_DB`       | Obrigatória | —       | banco de dados da aplicação e outbox                 |
| `POSTGRES_SSL`      | Opcional    | —       | `true` ou `false`; força ou desliga o TLS da conexão |

#### Pool, timeouts e retry de boot do PostgreSQL

Todas opcionais, lidas somente via `ConfigService`; os defaults (por `PROCESS_ROLE`) são aplicados em `api/src/config/database.config.ts`. `POSTGRES_QUERY_TIMEOUT_MS` deve ser **maior** que o `statement_timeout` efetivo do processo; caso contrário o boot falha. Valem para API e worker (`createPostgresOptions`); a CLI de migrations (`data-source.ts`) **não** herda estes limites. Explicação do comportamento em [Monitoramento de dependências](./platform/observability/flows/dependency-monitoring.md).

| Variável                           | Regra   | Default                       | Processo | Uso                                                                                                      |
| ---------------------------------- | ------- | ----------------------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `POSTGRES_POOL_MAX`                | Default | `10`                          | ambos    | máximo de conexões do pool `pg`                                                                          |
| `POSTGRES_CONNECTION_TIMEOUT_MS`   | Default | `5000`                        | ambos    | espera máxima para abrir conexão ou obter uma livre do pool                                              |
| `POSTGRES_IDLE_TIMEOUT_MS`         | Default | `10000`                       | ambos    | tempo até fechar uma conexão ociosa                                                                      |
| `POSTGRES_STATEMENT_TIMEOUT_MS`    | Default | API `30000` / worker `60000`  | ambos    | `statement_timeout` definido em toda sessão (por `PROCESS_ROLE`)                                         |
| `POSTGRES_QUERY_TIMEOUT_MS`        | Default | `POSTGRES_STATEMENT_TIMEOUT_MS` + `5000` | ambos | tempo após o qual o cliente desiste da resposta; deve ser maior que o statement timeout efetivo |
| `POSTGRES_CONNECT_RETRY_ATTEMPTS`  | Default | `10`                          | ambos    | tentativas de conexão no boot; esgotadas, registra `BOOTSTRAP_FAILED` e encerra com código `1`          |
| `POSTGRES_CONNECT_RETRY_DELAY_MS`  | Default | `3000`                        | ambos    | intervalo entre as tentativas de conexão no boot                                                         |

Toda sessão também usa `keepAlive` e `application_name` `danfy-api` ou `danfy-worker`.

Sem `POSTGRES_SSL`, a aplicação e a CLI de migrations usam TLS (com `rejectUnauthorized: false`) somente quando `NODE_ENV=production`. Um valor explícito prevalece sobre esse padrão em qualquer ambiente, e valores diferentes de `true` e `false` impedem o início do processo. Em produção, o Compose fixa `POSTGRES_SSL=false` porque o PostgreSQL roda na rede interna `app-network`; consulte [`deploy.md`](./deploy.md).

### Redis de cache e sessões

| Variável         | Regra       | Default | Uso                                     |
| ---------------- | ----------- | ------- | --------------------------------------- |
| `REDIS_HOST`     | Obrigatória | —       | host do Redis de cache, sessões e locks |
| `REDIS_PORT`     | Obrigatória | —       | porta do Redis principal                |
| `REDIS_PASSWORD` | Obrigatória | —       | senha do Redis principal                |
| `REDIS_TTL`      | Default     | `3600`  | TTL padrão do cache, em segundos        |

### BullMQ Redis e política dos jobs

API e worker compartilham a conexão e a política de jobs: a API e os handlers publicam trabalho, enquanto o worker consome e reconcilia as filas.

| Variável                    | Regra       | Default            | Uso                                     |
| --------------------------- | ----------- | ------------------ | --------------------------------------- |
| `BULLMQ_REDIS_HOST`         | Obrigatória | —                  | host do Redis dedicado às filas         |
| `BULLMQ_REDIS_PORT`         | Default     | `6379`             | porta do Redis das filas                |
| `BULLMQ_REDIS_PASSWORD`     | Condicional | —                  | senha do Redis das filas (obrigatória em produção)|
| `BULLMQ_REDIS_DB`           | Default     | `1`                | database lógico do Redis das filas      |
| `BULLMQ_PREFIX`             | Default     | `personal-finance` | namespace das chaves BullMQ             |
| `BULLMQ_DEFAULT_ATTEMPTS`   | Default     | `5`                | tentativas de jobs sem política própria |
| `BULLMQ_BACKOFF_TYPE`       | Default     | `exponential`      | backoff `fixed` ou `exponential`        |
| `BULLMQ_BACKOFF_DELAY_MS`   | Default     | `5000`             | intervalo base do backoff               |
| `BULLMQ_REMOVE_ON_COMPLETE` | Default     | `1000`             | quantidade de jobs concluídos retidos   |
| `BULLMQ_REMOVE_ON_FAIL`     | Default     | `5000`             | quantidade de jobs falhos retidos       |

`BULLMQ_REDIS_PASSWORD` é condicional. Com `NODE_ENV=production`, ela é obrigatória e não pode ser vazia: a validação do Joi falha na inicialização em vez de conectar a um Redis de filas sem autenticação. Fora de produção ela segue opcional no schema, mas o `docker-compose.yml` do repositório exige a variável definida e não vazia (`${BULLMQ_REDIS_PASSWORD:?...}`) e inicia o Redis com `--requirepass`; defina-a no `.env` da raiz, em `--env-file` ou no shell que executa o Compose, pois a interpolação do Compose não lê `API_ENV_FILE`/`WORKER_ENV_FILE`.

O exemplo local define `BULLMQ_REDIS_PORT=6381` porque essa é a porta publicada em `127.0.0.1` do host pelo `docker-compose.dev.yml` (o `docker-compose.yml` base não publica o Redis do BullMQ), e define explicitamente `BULLMQ_REDIS_DB=0`. Dentro da rede Compose, o serviço continua acessível em `bullmq-redis:6379`.

### Cloudflare R2

O storage é compartilhado: a API recebe e persiste assets, e o worker executa tarefas assíncronas de lifecycle, como a remoção de objetos substituídos.

| Variável                 | Regra       | Default | Uso                                              |
| ------------------------ | ----------- | ------- | ------------------------------------------------ |
| `R2_ENDPOINT`            | Obrigatória | —       | endpoint S3 compatível da conta Cloudflare       |
| `R2_ACCOUNT_ID`          | Obrigatória | —       | identificador da conta Cloudflare                |
| `R2_ACCESS_KEY_ID`       | Obrigatória | —       | identificador da credencial limitada aos buckets |
| `R2_SECRET_ACCESS_KEY`   | Obrigatória | —       | segredo da credencial R2                         |
| `R2_PUBLIC_BUCKET_NAME`  | Obrigatória | —       | bucket de objetos publicamente servidos          |
| `R2_PRIVATE_BUCKET_NAME` | Obrigatória | —       | bucket de objetos privados                       |
| `R2_PUBLIC_BASE_URL`     | Obrigatória | —       | URL pública ou domínio customizado dos assets    |

Use credenciais com privilégio mínimo e acesso somente aos buckets necessários. Valores fictícios com formatos válidos permitem o bootstrap, mas uploads e remoções exigem buckets e credenciais reais.

### Aplicação e notificações

| Variável                                     | Regra       | Default                          | Uso                                             |
| -------------------------------------------- | ----------- | -------------------------------- | ----------------------------------------------- |
| `FRONTEND_URL`                               | Obrigatória | —                                | base de redirecionamentos e links transacionais |
| `NODE_ENV`                                   | Default     | `development`                    | ambiente `development`, `production` ou `test`  |
| `NOTIFICATIONS_EMAIL_VERIFICATION_PATH`      | Default     | `/verification-email`            | rota do frontend usada no link de verificação   |
| `EMAIL_VERIFICATION_TOKEN_TTL_MINUTES`       | Default     | `15`                             | validade do token de verificação                |
| `SUPPORT_URL`                                | Condicional | `http://localhost:5173/support`¹ | link de suporte incluído nas mensagens          |

¹ `SUPPORT_URL` é obrigatória quando `MAIL_ENABLED=true`. O default só é aplicado quando o envio está desabilitado.

Essas variáveis são compartilhadas porque o fluxo de verificação pode ser iniciado pela API, em reenvios, ou pelo worker, ao consumir eventos persistidos na outbox.

### Parâmetros sensíveis de e-mail (cifragem em repouso)

Intenções de e-mail com parâmetro sensível (hoje, `verification_url` de `email-verification:v1`) guardam o valor em `email_messages.template_params` como envelope AES-256-GCM, e o descartam ao entrar em estado terminal. A criptografia é sempre ativa (não há flag de escrita) e a chave é obrigatória em API e worker. Contrato e rollout: [spec `email-params-encryption`](./specs/notifications/email-params-encryption/specs/requirements.md), [Email Verification](./notifications/email-templates/email-verification.md) e `DB-COMPAT-005` em [Compatibilidade de migrations](./architecture/compatibility.md).

| Variável                                           | Regra       | Default | Processo                 | Uso                                                                                                      |
| -------------------------------------------------- | ----------- | ------- | ------------------------ | -------------------------------------------------------------------------------------------------------- |
| `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY`             | Obrigatória | —       | API (escrita) e worker   | chave atual, base64 de 32 bytes; sem ela (ou inválida) API e worker não sobem                            |
| `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID`          | Default     | `k1`    | API (escrita) e worker   | id gravado no envelope; formato `[a-z0-9-]{1,16}`                                                        |
| `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY`    | Opcional    | —       | worker (leitura)         | chave anterior, base64 de 32 bytes, usada apenas para decifrar após rotação; exige o par `_PREVIOUS_KEY_ID` |
| `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY_ID` | Opcional    | —       | worker (leitura)         | id da chave anterior; exige o par `_PREVIOUS_KEY`                                                        |

- `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY` é validada no boot: precisa existir e decodificar para exatamente 32 bytes; a mensagem de erro nunca ecoa o valor. Gere com `openssl rand -base64 32`.
- **API e worker precisam da mesma chave.** A API cifra e o worker decifra. O worker sem a chave correta (ou com `keyId` desconhecido) não consegue decifrar: a intenção vira `FAILED_PERMANENT` com o código `EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED`.
- O worker lê envelopes e valores legados em claro (dual-read) enquanto o shim `DB-COMPAT-005` estiver ativo.
- **Produção.** O valor da chave fica no Bitwarden Secrets Manager, projeto `Danfy Production`, segredo `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY`. Ele é injetado nos env files de API e worker pelo repositório `danfy-infra`, que deve ser atualizado **antes** do deploy desta versão (sem a chave os processos não sobem). O valor nunca é comitado nem documentado; em desenvolvimento local use uma chave descartável gerada com `openssl rand -base64 32`.
- **Rotação (ordem obrigatória).** (1) O worker recebe primeiro `_KEY`/`_KEY_ID` com a chave nova e `_PREVIOUS_KEY`/`_PREVIOUS_KEY_ID` com a anterior, com ids **distintos**; (2) só depois a API passa a escrever com a nova chave (`_KEY`/`_KEY_ID` novos). **Nunca atualize a API antes do worker:** um envelope com `keyId` que o worker ainda não conhece falha na decifragem, e essa falha é permanente (`FAILED_PERMANENT` com `EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED`, sem retry), perdendo a intenção de e-mail. Remova a chave anterior quando não existir mais mensagem não terminal cifrada com ela. Não há rotação automática.

### Observabilidade (logging e alertas operacionais)

API e worker compartilham a configuração de `api/src/config/observability.config.ts` para logging estruturado (Pino), cooldown no Redis e alertas operacionais no Telegram. Consulte [`docs/platform/observability/README.md`](./platform/observability/README.md).

| Variável                           | Regra    | Default                                       | Validação / Tipo                                               | Uso                                                                      |
| ---------------------------------- | -------- | --------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `LOG_LEVEL`                        | Default  | `info` (`silent` em `NODE_ENV=test`)          | `fatal`, `error`, `warn`, `info`, `debug`, `trace` ou `silent` | nível mínimo de log estruturado emitido pelo Pino                        |
| `TELEGRAM_ALERTS_ENABLED`          | Default  | `false`                                       | boolean (`true`/`false`)                                       | habilita explicitamente envio de alertas operacionais ao Telegram        |
| `TELEGRAM_BOT_TOKEN`               | Opcional | `undefined`                                   | string não vazia quando definida                               | token do bot criado no BotFather (segredo restrito; nunca logar)         |
| `TELEGRAM_ALERT_CHAT_ID`           | Opcional | `undefined`                                   | string não vazia quando definida                               | identificador do chat/grupo privado destinatário dos alertas             |
| `TELEGRAM_API_BASE_URL`            | Default  | `https://api.telegram.org`                    | URI válida                                                     | URL base da Telegram Bot API (útil para mocks/testes isolados)           |
| `TELEGRAM_ALERT_TIMEOUT_MS`        | Default  | `4000`                                        | número (`1000` a `10000`)                                      | timeout rígido em ms por chamada HTTP ao Telegram                        |
| `ALERT_COOLDOWN_CRITICAL_SECONDS`  | Default  | `900`                                         | número (`60` a `86400`)                                        | janela padrão de deduplicação no Redis (15 min) para alertas `CRITICAL`  |
| `ALERT_COOLDOWN_WARN_SECONDS`      | Default  | `1800`                                        | número (`60` a `86400`)                                        | janela padrão de deduplicação no Redis (30 min) para alertas `WARN`      |

Regras de ativação e recomendações de produção/segurança:

- **Testes automatizados (`NODE_ENV=test`):** resolvem sempre para `NoopOperationalAlertNotifier`, independentemente das demais variáveis, garantindo que nenhuma chamada HTTP real seja disparada ao Telegram durante suítes automatizadas.
- **Ativação fora de `test`:** o `TelegramOperationalAlertNotifier` só é ativado quando `TELEGRAM_ALERTS_ENABLED=true` **e** `TELEGRAM_BOT_TOKEN` e `TELEGRAM_ALERT_CHAT_ID` estão preenchidos. Se `TELEGRAM_ALERTS_ENABLED=true` sem credenciais completas, o sistema emite um log `warn` no boot e faz fallback seguro para `NoopOperationalAlertNotifier` sem impedir a inicialização.
- **Segurança e operação:** mantenha `TELEGRAM_ALERTS_ENABLED=false` em desenvolvimento local/CI; em produção, armazene `TELEGRAM_BOT_TOKEN` apenas como secret de ambiente (nunca em logs, erros ou repositório), envie alertas somente para um grupo/chat privado dedicado e mantenha `TELEGRAM_ALERT_TIMEOUT_MS` limitado (`4000` ms) para preservar o isolamento não-bloqueante.
- **Nível de log:** use `LOG_LEVEL=info` em produção (JSON no `stdout`) e ajuste temporariamente para `debug` apenas durante investigações controladas, respeitando sempre a política Zero-PII.

## Somente API

### HTTP, autenticação e OAuth

As variáveis marcadas como condicionais abaixo são obrigatórias quando `PROCESS_ROLE=api` e opcionais para o worker.

| Variável                   | Regra       | Default | Uso                                                      |
| -------------------------- | ----------- | ------- | -------------------------------------------------------- |
| `APP_URL`                  | Condicional | —       | URL pública da API e issuer dos tokens                   |
| `PORT`                     | Default     | `3000`  | porta HTTP                                               |
| `SWAGGER_ENABLED`          | Opcional    | —       | `true` ou `false`; controla a montagem do Swagger (`/docs`, `/docs-json` e `/docs-yaml`) |
| `JWT_ACCESS_SECRET`                    | Condicional | —       | assinatura do access token; mínimo de 32 caracteres (`43` após `trim` em `NODE_ENV=production`) |
| `JWT_REFRESH_SECRET`                   | Condicional | —       | assinatura do refresh token; mínimo de 32 caracteres (`43` após `trim` em `NODE_ENV=production`) |
| `PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET` | Condicional | —     | chave HMAC para rate limit da troca de senha; mínimo de 32 caracteres (`43` após `trim` em `NODE_ENV=production`) |
| `JWT_ACCESS_EXPIRES_IN`                | Condicional | —       | duração do access token                                                |
| `JWT_REFRESH_EXPIRES_IN`   | Condicional | —       | duração do refresh token                                 |
| `GOOGLE_CLIENT_ID`         | Condicional | —       | client ID OAuth da aplicação Web                         |
| `GOOGLE_CLIENT_SECRET`     | Condicional | —       | client secret OAuth                                      |
| `GOOGLE_CALLBACK_URL`      | Condicional | —       | callback do login Google                                 |
| `GOOGLE_LINK_CALLBACK_URI` | Condicional | —       | callback para vincular Google a uma sessão autenticada   |
| `CSRF_ALLOWED_ORIGINS`     | Condicional | —       | lista CSV de origins completas aceitas pelo Origin Guard |

Invariantes de boot dos segredos de autenticação (`api/src/config/auth-secrets-env.schema.ts`, aplicáveis somente quando `PROCESS_ROLE=api`; o `worker` não exige esses segredos):

- **Comprimento mínimo (após `trim`):** `32` caracteres em `development`/`test` e **mínimo de `43` caracteres em `NODE_ENV=production`** (gere com `openssl rand -base64 48`).
- **Segredos distintos:** `JWT_ACCESS_SECRET !== JWT_REFRESH_SECRET` é exigido em **todos** os ambientes; em `NODE_ENV=production`, todos os **3** segredos (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` e `PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET`) devem ser distintos dois a dois.
- **Rejeição de placeholders em produção:** em `NODE_ENV=production`, valores com prefixo `replace_with_`, `example_`, `container-smoke-`, `ci-` ou o valor padrão de testes (`test-password-change-hmac-secret-32-characters`) impedem o boot, sem ecoar o conteúdo dos segredos nas mensagens de erro.

Em produção, as callbacks precisam coincidir exatamente com as URIs autorizadas no Google Cloud Console.

Sem `SWAGGER_ENABLED`, a API adota padrão fail-closed fora de desenvolvimento: o Swagger fica habilitado apenas em `NODE_ENV=development` e desabilitado (`404` em `/docs`, `/docs-json` e `/docs-yaml`) em `NODE_ENV=production` e `NODE_ENV=test`. Um valor explícito (`true` ou `false`) prevalece em qualquer ambiente, e valores inválidos impedem o boot. O processo `worker` não exige `SWAGGER_ENABLED`.

### Readiness

| Variável                       | Regra   | Default | Uso                                                                                                  |
| ------------------------------ | ------- | ------- | ---------------------------------------------------------------------------------------------------- |
| `HEALTH_READINESS_CACHE_TTL_MS` | Default | `5000`  | tempo de cache do resultado de `GET /health/readiness`; chamadas simultâneas compartilham a verificação |

Veja [Deploy](./deploy.md#7-health-checks).

### Rate limiting

| Variável                           | Regra    | Default   | Uso                                                              |
| ---------------------------------- | -------- | --------- | ---------------------------------------------------------------- |
| `THROTTLE_DEFAULT_TTL`             | Default  | `60000`   | janela global, em milissegundos                                  |
| `THROTTLE_DEFAULT_LIMIT`           | Default  | `20`      | limite global por janela                                         |
| `THROTTLE_AUTH_SIGNIN_TTL`         | Opcional | `60000`   | janela do login, em milissegundos                                |
| `THROTTLE_AUTH_SIGNIN_LIMIT`       | Opcional | `5`       | tentativas de login por janela                                   |
| `THROTTLE_AUTH_SIGNIN_BLOCKED_TTL` | Opcional | `600000`  | bloqueio após exceder o login, em milissegundos                  |
| `THROTTLE_AUTH_SIGNUP_TTL`         | Opcional | `600000`  | janela do cadastro, em milissegundos                             |
| `THROTTLE_AUTH_SIGNUP_LIMIT`       | Opcional | `10`      | cadastros permitidos por janela                                  |
| `THROTTLE_AUTH_SIGNUP_BLOCKED_TTL` | Opcional | `1800000` | bloqueio após exceder o cadastro, em milissegundos               |

As variáveis `THROTTLE_AUTH_*` são efetivas: `AuthThrottlerGuard` aplica o perfil `signin` em `POST /auth/sign-in` e `GET /auth/google` e o perfil `signup` em `POST /auth/sign-up`. Cada uma é validada pelo Joi como inteiro positivo (valor presente e inválido, como `0`, `-1`, `1.5` ou texto, impede o boot); quando omitida, vale o default de `AUTH_CONSTANTS.throttles` (`api/src/common/models/constants/auth.constants.ts`), que é a única fonte dos padrões. Os limites das demais rotas (`refresh`, verificação de e-mail etc.) continuam fixos no código. O limite é contado por IP (`request.ip`); veja a dependência da topologia de proxy em [Deploy](./deploy.md#headers-obrigatórios).

### Fiscal Notes (NFC-e SEFAZ-CE, SEFAZ-PI e Relay BR)

Configuração definida em `api/src/config/fiscal-notes.config.ts` para consulta à SEFAZ-CE (`23`) e à SEFAZ-PI (`22`), roteamento opcional pelo SEFAZ BR Relay, cache Redis de notas parseadas, rate limiting de cache miss e Circuit Breaker distribuído (todas opcionais com defaults seguros):

| Variável                               | Regra   | Default                       | Validação Joi                      | Uso                                                             |
| -------------------------------------- | ------- | ----------------------------- | ---------------------------------- | --------------------------------------------------------------- |
| `FISCAL_NOTES_SEFAZ_CE_BASE_URL`       | Default | `http://nfce.sefaz.ce.gov.br` | URI com esquema `http` ou `https`  | URL base allowlisted dos endpoints de NFC-e da SEFAZ-CE (modo direto) |
| `FISCAL_NOTES_SEFAZ_PI_BASE_URL`       | Default | `https://www.sefaz.pi.gov.br` | URI com esquema `http` ou `https`  | URL base allowlisted da SEFAZ-PI (modo direto)                  |
| `FISCAL_NOTES_BR_RELAY_URL`            | Condicional | —                         | URI `http`/`https`; exige `FISCAL_NOTES_BR_RELAY_SECRET` | URL base do SEFAZ BR Relay (sem path). Com URL e segredo, **todas** as UFs passam pelo relay; sem eles, chamada direta (dev local no Brasil) |
| `FISCAL_NOTES_BR_RELAY_SECRET`         | Condicional | —                         | string com mínimo de `32` caracteres; exige `FISCAL_NOTES_BR_RELAY_URL` | segredo compartilhado enviado em `X-Relay-Secret`; vem do Bitwarden, nunca é versionado |
| `FISCAL_NOTES_BR_RELAY_TIMEOUT_OVERHEAD_MS` | Default | `2000`               | inteiro (`500` a `5000`)           | folga somada ao timeout HTTP por tentativa ao chamar o relay    |
| `FISCAL_NOTES_HTTP_TIMEOUT_MS`         | Default | `7000`                        | inteiro (`1000` a `15000`)         | timeout em ms por tentativa HTTP na SEFAZ (ou base do timeout até o relay) |
| `FISCAL_NOTES_HTTP_RETRY_BACKOFF_MS`   | Default | `400`                         | inteiro (`50` a `3000`)            | intervalo de espera antes do único retry transitório            |
| `FISCAL_NOTES_HTTP_MAX_RESPONSE_BYTES` | Default | `1048576`                     | inteiro (`65536` a `1048576`)      | limite máximo do corpo HTTP da SEFAZ (1 MB por padrão)          |
| `FISCAL_NOTES_CACHE_TTL_SECONDS`       | Default | `1200`                        | inteiro (`60` a `3600`)            | TTL em segundos do cache Redis da nota parseada e sanitizada    |
| `FISCAL_NOTES_RL_USER_PER_MINUTE`      | Default | `5`                           | inteiro (`1` a `100`)              | limite de consultas SEFAZ em cache miss por usuário em 1 min    |
| `FISCAL_NOTES_RL_USER_PER_HOUR`        | Default | `30`                          | inteiro (`1` a `1000`)             | limite de consultas SEFAZ em cache miss por usuário em 1 hora   |
| `FISCAL_NOTES_RL_GLOBAL_PER_MINUTE`    | Default | `40`                          | inteiro (`1` a `1000`)             | limite global da VPS em cache miss por UF em 1 min              |
| `FISCAL_NOTES_CB_FAILURE_THRESHOLD`    | Default | `5`                           | inteiro (`1` a `50`)               | falhas consecutivas de infra/parser para abrir o Circuit Breaker |
| `FISCAL_NOTES_CB_COOLDOWN_SECONDS`     | Default | `60,120,300`                  | CSV de inteiros positivos (`>= 5`) | degraus progressivos de cooldown do Circuit Breaker em segundos |

Consulte [`docs/fiscal-notes/reference/redis-keys-and-limits.md`](./fiscal-notes/reference/redis-keys-and-limits.md) para detalhes operacionais de rate limit, cache e Circuit Breaker.

O relay é ativado **somente** quando `FISCAL_NOTES_BR_RELAY_URL` e `FISCAL_NOTES_BR_RELAY_SECRET` estão definidos; definir apenas um dos dois falha o boot (Joi). Estas variáveis pertencem apenas ao processo `api`. O serviço `sefaz-relay/` tem variáveis próprias (`FISCAL_NOTES_BR_RELAY_SECRET`, `RELAY_UPSTREAM_TIMEOUT_MS`, `VERCEL_REGION`), configuradas na Vercel. Contrato, segredos (Bitwarden) e runbook em [SEFAZ Relay: Contrato e Operação](./fiscal-notes/reference/sefaz-relay-contract-and-operations.md).

## Somente worker

### Filas, outbox e health

| Variável                              | Regra       | Default  | Uso                                             |
| ------------------------------------- | ----------- | -------- | ----------------------------------------------- |
| `BULLMQ_DEFAULT_CONCURRENCY`          | Default     | `5`      | concorrência dos consumers BullMQ               |
| `OUTBOX_POLL_INTERVAL_MS`             | Default     | `1000`   | intervalo entre polls da outbox                 |
| `OUTBOX_BATCH_SIZE`                   | Default     | `25`     | mensagens reclamadas por lote                   |
| `OUTBOX_CONCURRENCY`                  | Default     | `5`      | mensagens processadas simultaneamente           |
| `OUTBOX_LEASE_MS`                     | Default     | `30000`  | duração do lease de uma mensagem                |
| `OUTBOX_LEASE_RENEW_INTERVAL_MS`      | Default     | `10000`  | frequência de renovação do lease                |
| `EMAIL_ENQUEUE_RECONCILE_INTERVAL_MS` | Default     | `30000`  | intervalo da reconciliação PostgreSQL/BullMQ    |
| `EMAIL_ENQUEUE_RECONCILE_BATCH_SIZE`  | Default     | `100`    | intenções verificadas por reconciliação         |
| `EMAIL_ENQUEUE_STALE_AFTER_MS`        | Default     | `30000`  | idade mínima para uma intenção ser reconciliada |
| `WORKER_SHUTDOWN_TIMEOUT_MS`          | Default     | `30000`  | limite do encerramento gracioso                 |
| `WORKER_HEARTBEAT_INTERVAL_MS`        | Default     | `10000`  | frequência de atualização do heartbeat          |
| `WORKER_HEARTBEAT_TTL_MS`             | Default     | `30000`  | idade máxima aceita pelo health check           |
| `WORKER_INSTANCE_ID`                  | Operacional | hostname | identidade única da réplica                     |

O bootstrap rejeita configurações que violem estas relações:

- `OUTBOX_LEASE_RENEW_INTERVAL_MS < OUTBOX_LEASE_MS`;
- `OUTBOX_CONCURRENCY <= OUTBOX_BATCH_SIZE`;
- `WORKER_HEARTBEAT_INTERVAL_MS < WORKER_HEARTBEAT_TTL_MS`.

### Monitor de dependências e backoff dos pollers

Somente worker; todas opcionais e validadas no Joi. Veja [Monitor de dependências e backoff](./platform/workers/dependency-monitor-and-poller-backoff.md).

| Variável                                | Regra   | Default | Uso                                                                                  |
| --------------------------------------- | ------- | ------- | ------------------------------------------------------------------------------------ |
| `DEPENDENCY_MONITOR_INTERVAL_MS`        | Default | `15000` | intervalo entre ciclos de sonda de PostgreSQL, Redis de cache e Redis do BullMQ      |
| `DEPENDENCY_MONITOR_PROBE_TIMEOUT_MS`   | Default | `2000`  | limite de cada sonda (`SELECT 1` / `PING`)                                           |
| `DEPENDENCY_MONITOR_FAILURE_THRESHOLD`  | Default | `3`     | falhas seguidas para a dependência ir a `DOWN` (um alerta `CRITICAL`)                |
| `DEPENDENCY_MONITOR_RECOVERY_THRESHOLD` | Default | `2`     | sucessos seguidos para voltar a `UP` (um alerta `RESOLVED`)                          |
| `WORKER_POLLER_BACKOFF_MAX_MS`          | Default | `60000` | teto do backoff exponencial dos pollers após falhas seguidas                         |

### E-mail transacional

| Variável                                       | Regra       | Default                    | Uso                                             |
| ---------------------------------------------- | ----------- | -------------------------- | ----------------------------------------------- |
| `MAIL_ENABLED`                                 | Default     | `false`                    | habilita chamadas ao provider externo           |
| `MAIL_PROVIDER`                                | Default     | `noop`                     | provider `noop` ou `brevo`                      |
| `MAIL_DEFAULT_FROM_EMAIL`                      | Condicional | —                          | remetente padrão de e-mails sem template        |
| `MAIL_DEFAULT_FROM_NAME`                       | Opcional    | —                          | nome do remetente padrão                        |
| `BREVO_API_KEY`                                | Condicional | —                          | obrigatória com worker, mail habilitado e Brevo |
| `BREVO_API_BASE_URL`                           | Default     | `https://api.brevo.com/v3` | endpoint do provider                            |
| `BREVO_API_TIMEOUT_MS`                         | Default     | `10000`                    | timeout das chamadas                            |
| `BREVO_API_MAX_RETRIES`                        | Default     | `2`                        | retries do cliente antes de falhar              |
| `BREVO_TEMPLATE_WELCOME_EMAIL_V1_ID`           | Condicional | —                          | mapping Brevo de `welcome-email:v1`             |
| `BREVO_TEMPLATE_EMAIL_VERIFICATION_V1_ID`      | Condicional | —                          | mapping Brevo de `email-verification:v1`        |
| `BREVO_TEMPLATE_PASSWORD_CHANGED_V1_ID`        | Condicional | —                          | mapping Brevo de `password-changed:v1`          |
| `BREVO_TEMPLATE_PASSWORD_CHANGE_BLOCKED_V1_ID` | Condicional | —                          | mapping Brevo de `password-change-blocked:v1`   |

Para desenvolvimento e testes, mantenha `MAIL_ENABLED=false` e `MAIL_PROVIDER=noop`.

Os mappings devem ser inteiros positivos e são obrigatórios somente no worker
com mail real e provider Brevo. Eles variam por ambiente e nunca são persistidos
em `email_messages`.

### Welcome e-mail

| Variável                               | Regra   | Default                       | Uso                                          |
| -------------------------------------- | ------- | ----------------------------- | -------------------------------------------- |
| `NOTIFICATIONS_DASHBOARD_PATH`         | Default | `/dashboard`                  | link do dashboard no template de boas-vindas |
| `NOTIFICATIONS_EMAIL_PREFERENCES_PATH` | Default | `/settings/email-preferences` | link de preferências no template             |
| `SUPPORT_URL_LABEL`                    | Default | `Central de ajuda`            | rótulo do link de suporte                    |

## Auditoria do exemplo

Na revisão desta referência:

- o schema Joi declarou 124 variáveis;
- as 124 variáveis aparecem em `.env.exemple` (incluindo `SWAGGER_ENABLED` e as demais opcionais de pool, readiness e monitor, comentadas com o comportamento/default);
- `.env.exemple` contém ainda `APP_VERSION` e `WORKER_INSTANCE_ID`, consumidas fora do schema;
- nenhuma variável exigida pelo Joi ficou ausente;
- os sete campos obrigatórios do Cloudflare R2 estão presentes;
- os exemplos de credenciais usam placeholders explícitos e não se parecem com secrets reais.

Ao adicionar ou remover configuração, atualize no mesmo commit:

1. o schema Joi ou o consumidor operacional;
2. `.env.exemple`;
3. esta referência;
4. o guia afetado, quando o fluxo de desenvolvimento ou deploy mudar.
