---
area: security
type: reference
status: current
last_reviewed: 2026-12-17
related:
  - ../architecture.md
  - ../architecture/module-boundaries.md
  - ../auth/README.md
  - ../auth/concepts/csrf-origin-check.md
  - ../errors/README.md
  - ../database/schema.md
  - ../../SECURITY.md
  - ../platform/observability/README.md
  - ../platform/ci-cd/continuous-integration.md
  - ../platform/ci-cd/continuous-delivery.md
  - ../specs/platform/http-client-error-handling/specs/requirements.md
  - ../specs/notifications/email-params-encryption/specs/requirements.md
  - ../architecture/compatibility.md
---

# Baseline de Segurança e Modelo de Ameaças (Danfy Backend)

Este documento define os controles técnicos de segurança vigentes no backend da Danfy e serve como fonte autoritativa para implementação e revisão de segurança de novas features e pull requests.

Para divulgação responsável de vulnerabilidades externas, consulte a [Política de Segurança](../../SECURITY.md).

---

## 1. Superfície de Ataque e Princípios

A Danfy é uma API financeira pessoal multi-tenant separada em dois papéis de processo (`PROCESS_ROLE=api` e `PROCESS_ROLE=worker`), utilizando PostgreSQL 16, dois ambientes Redis (cache/sessões e BullMQ com `noeviction`) e Cloudflare R2.

Princípios obrigatórios:

1. **Deny-by-default na borda HTTP:** toda rota é protegida pela cadeia global de guards; exceções precisam ser explícitas e justificadas.
2. **Isolamento multi-tenant no acesso a dados:** nenhum recurso pertencente a um usuário pode ser lido, vinculado ou mutado por outro usuário, direta ou indiretamente.
3. **Defesa em profundidade:** regras críticas de integridade e isolamento existem na borda HTTP, no domínio/aplicação e em constraints do PostgreSQL.
4. **Higiene de segredos e dados sensíveis:** credenciais, tokens, secrets e PII desnecessária nunca aparecem em respostas HTTP, logs, payloads da Transactional Outbox ou jobs BullMQ.

---

## 2. Cadeia Global de Guards e Política de Bypasses

Em `api/src/app/api/api.module.ts`, quatro `APP_GUARD`s são executados globalmente nesta ordem:

1. **`OriginGuard`**: bloqueia requisições mutáveis (`POST`, `PUT`, `PATCH`, `DELETE`) provenientes de origens fora de `CSRF_ALLOWED_ORIGINS`.
2. **`JwtAuthGuard`**: exige access token válido em cookie `HttpOnly` e popula o usuário autenticado.
3. **`EmailVerificationStatusGuard`**: bloqueia usuários em estado `PENDING_EMAIL_VERIFICATION` em rotas protegidas.
4. **`AuthThrottlerGuard`** (extensão de `ThrottlerGuard`): aplica rate limiting distribuído com storage Redis (`ThrottlerStorageRedisService`). Nas rotas marcadas com `@AuthThrottle('signin' | 'signup')` (`POST /auth/sign-up`, `POST /auth/sign-in` e `GET /auth/google`), limite, janela e bloqueio vêm de `THROTTLE_AUTH_*` em milissegundos, com os valores de `AUTH_CONSTANTS.throttles` como default.

### Decorators de bypass (exigem revisão rigorosa)

Todo novo uso dos decorators abaixo abre a superfície de ataque e deve ser auditado explicitamente em code review:

| Decorator | Efeito | Quando é aceitável |
| --- | --- | --- |
| `@Public()` | Pula `JwtAuthGuard` e `EmailVerificationStatusGuard` | Fluxos explicitamente públicos (health checks, login, cadastro, verificação/OAuth callbacks) com validação própria de segurança e rate limit adequado. |
| `@SkipOriginCheck()` | Pula `OriginGuard` | Apenas callbacks/rotas onde o navegador legitimamente envia origem externa (ex.: OAuth callback) e que possuam proteção própria contra CSRF (ex.: `state` stateful no Redis). |
| `@AllowPendingEmailVerification()` | Permite acesso com e-mail ainda não verificado | Aplicado por método (nunca na classe do controller) apenas às rotas estritamente necessárias ao usuário pendente: listar/revogar sessões, logout e reenvio/status da verificação de e-mail. Vincular provider (`/auth/providers/link/*`) e trocar senha (`/auth/password/change*`) exigem e-mail verificado e retornam `403 EMAIL_VERIFICATION_REQUIRED` para conta pendente. |
| `@SkipThrottle()` | Remove rate limiting | Apenas rotas comprovadamente seguras e justificadas (ex.: probes internos controlados), nunca em endpoints de autenticação, escrita ou alto custo. |

---

## 3. Autenticação, Sessões e CSRF

- **Cookies de sessão:** access token e refresh token trafegam em cookies `HttpOnly`, com `secure`, `sameSite` e `path` definidos em `AUTH_CONSTANTS` e manipulados de forma centralizada por `api/src/common/utils/auth-cookies.util.ts`. Tokens nunca devem ser retornados no corpo de endpoints comuns de login ou logados.
- **Segredos no boot, `HS256` e claim `typ` (`#175`):** em `PROCESS_ROLE=api`, o boot aplica validação fail-fast (`getAuthSecretsConfigInvariantError`) para `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` e `PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET`: `JWT_ACCESS_SECRET` e `JWT_REFRESH_SECRET` devem ser distintos em todos os ambientes; em `NODE_ENV=production`, os três segredos exigem comprimento mínimo de `43` caracteres (após `trim`), bloqueio de prefixos/valores placeholder e distinção par a par entre si — mensagens de falha indicam apenas os nomes das variáveis, sem jamais ecoar valores. A assinatura e a verificação de access e refresh tokens restringem o algoritmo explicitamente a `HS256` e validam a claim `typ` (`'access'` vs `'refresh'`), rejeitando qualquer `typ` incompatível com `401` (com tolerância transitória apenas para tokens legados sem `typ` durante `DB-COMPAT-008` em [`compatibility.md`](../architecture/compatibility.md)).
- **Limite de sessões ativas por usuário (`#172`):** cada usuário mantém no máximo `10` sessões ativas (`AUTH_CONSTANTS.sessions.maxActivePerUser = 10`). As sessões são indexadas no `ZSET` versionado `auth:sessions:v2:{userId}` (ordenado por `loginAt`) com criação, poda de órfãos e descarte atômico das sessões mais antigas via script Lua (`CREATE_REFRESH_SESSION_SCRIPT`), removendo em conjunto `auth:rt:*` e `auth:rt-family:*` da sessão descartada para evitar falsos positivos de replay; durante `DB-COMPAT-007`, o `SET` legado `auth:sessions:{userId}` coexiste com dual-read e dual-cleanup.
- **Rotação e revogação:** refresh tokens rotacionam a cada uso; sessões são rastreadas no Redis; logout e troca de senha invalidam tokens via blacklist/sessões e incremento de `users.credential_version`.
- **Uso único do refresh token:** cada login cria uma família de refresh token (claim `fid`), preservada nas rotações. A chave `auth:rt-family:{userId}:{fid}` guarda o `jti` do único token vivo da cadeia, com TTL do refresh renovado a cada rotação; a memória cresce com as sessões ativas, nunca com as rotações. A rotação é atômica (script Lua): só aceita o token cujo `jti` é o atual da família e já cria a sessão seguinte. Reapresentar qualquer token anterior da cadeia (replay) responde `401 POTENTIAL_SESSION_HIJACKING`, revoga todas as sessões e famílias e incrementa `users.credential_version`; requisições concorrentes com o mesmo token resultam em uma rotação e um replay. Logout, revogação manual e expiração removem a família e respondem `401 INVALID_REFRESH_TOKEN` sem revogar outras sessões. Tokens emitidos antes das famílias (sem `fid`) rotacionam sem detecção de replay até expirarem (no máximo 7 dias). Clientes devem serializar o refresh, inclusive entre abas. Veja [detecção de replay](../auth/decisions/refresh-token-replay-detection.md).
- **Hardening de borda JWT — limpeza seletiva de cookies e telemetria (`#67`, `#68`):** no `JwtAuthGuard`, `clearAuthCookies` é chamado automaticamente apenas em falhas definitivas, estruturais ou revogadas (`malformed_token`, `invalid_signature`, `invalid_token_type`, `missing_required_claim`, `token_revoked`, `credential_version_mismatch`, `user_not_found`, `user_blocked`), preservando `refreshToken` em `token_expired`, `missing_token`, `token_not_active` e `unknown` (para que `POST /auth/refresh` continue operacional) e sem limpar cookies nem converter para `401` em falhas `5xx`/infraestrutura (como `503 DATABASE_UNAVAILABLE`). Toda rejeição incrementa o contador `auth_jwt_rejected_total` (`reason`, `tokenKind`), e categorias anômalas emitem o evento de log `AUTH_JWT_REJECTED` com rate limit em memória (`10` logs por `60s` por categoria, com `suppressedCount` na retomada) e política estrita Zero-PII (nunca registra token, cookie, `jti`, `userId`, e-mail, IP ou header `Authorization`). Veja [Observabilidade](../platform/observability/README.md).
- **Senhas locais:** validadas contra o limite UTF-8 de 72 bytes do bcrypt (`@IsPasswordWithinUtf8ByteLimit()`) para evitar truncamento silencioso. Consulte `docs/auth/concepts/local-password-policy.md`.
- **OAuth linking:** nenhum fluxo faz auto-link silencioso de provedor, inclusive o login Google (`GET /auth/google/callback`): ele só autentica quem já possui aquele `googleId` vinculado ou cria conta nova para e-mail Google verificado; e-mail já cadastrado é recusado com redirect `account_link_required` (sem cookies) e o vínculo só ocorre pelo fluxo autenticado `GET /auth/providers/link/google`. E-mail Google não verificado nunca localiza nem cria conta. Veja [login Google](../auth/flows/google-login.md) e a [spec](../specs/auth/google-login-account-linking/specs/requirements.md).
- **CSRF nos fluxos OAuth do Google:** login e vínculo usam `state` aleatório de uso único (Redis, TTL de 10 min, `CacheKeys.auth.googleOAuthState`), PKCE S256 e um cookie `HttpOnly; SameSite=Lax` com `Path` restrito ao callback, que liga o `state` ao navegador que iniciou o fluxo (`GoogleOAuthStateStore`). O callback é rejeitado, sem trocar o `code` nem criar sessão ou vínculo, quando o `state` é ausente, desconhecido, expirado ou reutilizado, ou quando o cookie falta ou diverge; no vínculo, a sessão (`accessToken`) também precisa ser a do usuário que iniciou o fluxo. Veja [State e PKCE do OAuth Google](../auth/decisions/google-link-state-in-redis.md).
- **Proteção CSRF (`OriginGuard`):** `OriginGuard` permite requisições sem cabeçalhos `Origin` e `Referer` por compatibilidade com clientes não-navegador/CLI. Por isso, a proteção contra CSRF em navegadores depende da combinação de `OriginGuard` + política `SameSite` dos cookies + proibição de mutações via métodos seguros (`GET`/`HEAD`/`OPTIONS`).

---

## 4. Autorização Multi-Tenant (BOLA / IDOR)

- **Identidade confiável:** o `userId` sempre vem do principal autenticado via `@CurrentUser()`, nunca de `req.body`, `req.query` ou `req.params`.
- **IDOR direto:** leituras, atualizações, arquivamentos e deleções por ID devem filtrar por `(id, userId)` no repositório/query — nunca buscar apenas por `id` e checar depois de expor ou mutar.
- **IDOR indireto (relacionamentos):** toda operação que referencia IDs de outros recursos (`accountId`, `destinationAccountId`, `categoryId`, `assetId`, `templateId` customizado) deve verificar ownership de **todos** os recursos referenciados dentro do escopo/transação da operação. Chaves estrangeiras simples no PostgreSQL garantem existência da linha, mas **não** garantem que os registros pertencem ao mesmo `userId`.
- **Recursos globais vs privados:** recursos de catálogo institucional (ex.: `account_templates` com `template_type = 'INSTITUTIONAL'` ou categorias de sistema) nunca podem ser editados ou removidos por usuários comuns.

---

## 5. Validação de Entrada e Exposição de Saída (BOPLA / Mass Assignment)

- **Pipe global:** `main.ts` configura `ValidationPipe` com `whitelist: true`, `forbidNonWhitelisted: true` e `transform: true` com `enableImplicitConversion: true`.
- **Riscos que o pipe global NÃO elimina sozinho:**
  - campos de controle expostos indevidamente no Request DTO (ex.: `userId`, `status`, `isSystem`, `templateType`, `effectiveAt` arbitrário);
  - objetos aninhados sem `@ValidateNested()` e `@Type()`, ou propriedades tipadas como `any`/`Record<string, unknown>`;
  - coerções inesperadas causadas por `enableImplicitConversion: true` (ex.: strings convertidas para boolean/number sem decorator específico como `@ParseBooleanQueryParam()` ou validação explícita de inteiro seguro);
  - limites ausentes em coleções (`@ArrayMaxSize()`), strings (`@MaxLength()` usando constantes de `@/common/models/constants`) e parâmetros de paginação.
- **Parâmetros de rota:** IDs em `@Param()` usam `ParseUUIDPipe`; valor não-UUID responde `400 BAD_REQUEST` antes de chegar ao use case ou ao PostgreSQL, sem alerta operacional.
- **Limites numéricos:** todo DTO de listagem paginada limita `page` com `@Max(<ENTIDADE>_LIST_MAX_PAGE)` (constante centralizada, hoje `10000`, mantendo `(page - 1) * limit` longe do overflow de `bigint`). Campos mapeados a colunas `integer` (ex.: `categories.sort_order`) têm `@Max(2147483647)` por constante, com a mesma checagem na entidade de domínio.
- **Corpo de rotas com Passport:** rotas cujo guard roda antes do `ValidationPipe` global (ex.: `POST /auth/sign-in` com `LocalAuthGuard`) validam o corpo no próprio guard com o mesmo contrato de erro, para que tipos inválidos respondam `400` e nunca `500`, sem diferença entre conta existente e inexistente.
- **Saída segura:** controllers sempre retornam Response DTOs explícitos (nunca entidades ORM nem entidades de domínio cruas). Campos sensíveis (`passwordHash`, `refreshTokenHash`, tokens internos) têm `{ select: false }` no ORM e nunca aparecem em DTOs de resposta.
- **Hash de senha fora do cache:** `auth_providers.password_hash` usa `{ select: false }`: leituras comuns de usuário não carregam o hash e o cache Redis de usuário (`users:v2:id:<id>`) nunca o serializa. A validação de credenciais (`findCredentialsByEmail`) e a troca de senha (`findByIdWithCredentialsForUpdate`) leem o hash por caminhos dedicados, sem cache. A chave `users:id:*` anterior, que continha o hash, não é mais lida e expira pelo TTL de 5 minutos.

---

## 6. Proteção Contra Abuso de Recursos

- **Rate limiting distribuído:** `AuthThrottlerGuard` usa Redis; fluxos críticos de credenciais (login, cadastro, reenvio de e-mail, alteração de senha) devem manter limites dedicados (ex.: `@Throttle()`, `PasswordChangeCostGuard`, scripts Lua atômicos).
- **Topologia de proxy e IP do cliente:** o rate limit usa `request.ip` como chave, e o rastreamento de sessão (IP e geolocalização) usa o mesmo IP. Em produção `trust proxy = 1`: a API confia em um único proxy e usa a **última** entrada de `X-Forwarded-For`. O proxy imediatamente à frente da API deve sobrescrever o header com o IP real do cliente e, havendo CDN ou outro proxy antes dele, restaurá-lo com `real_ip` a partir das faixas oficiais; do contrário clientes distintos dividem o mesmo bucket e as sessões registram o IP da borda. Alterar a topologia exige revisar `trust proxy` junto. Veja [Headers obrigatórios](../deploy.md#headers-obrigatórios).
- **Paginação e consultas:** endpoints de listagem e comandos de lote precisam impor limite máximo por página/batch e evitar varreduras ilimitadas.
- **Custo criptográfico e de mídia:** respeitar limites de tamanho de senha (UTF-8 bytes) e limites de tamanho/dimensão no processamento de arquivos com `sharp`.
- **Limites monetários e agregados:** cada lançamento e o saldo inicial de conta são limitados a R$ 1 bilhão (`100000000000` centavos); o volume de cada conta (saldo inicial + soma dos lançamentos não excluídos) nunca passa de `Number.MAX_SAFE_INTEGER` e a escrita que o ultrapassaria responde `422 ACCOUNT_AMOUNT_LIMIT_EXCEEDED` sem persistir. Somas entre contas que ainda estourem a faixa segura respondem `422 AGGREGATE_AMOUNT_OUT_OF_RANGE`, nunca `500` com alerta. Veja [amount-limits](../specs/transactions/amount-limits/specs/requirements.md).
- **Erros do parser de corpo e alertas sem autenticação:** requisições rejeitadas pelo parser antes do roteamento (corpo acima de `100kb`, charset ou `Content-Encoding` não suportado) respondem `413`/`415`/`400` com código estável e mensagem fixa, sem log `UNHANDLED_HTTP_EXCEPTION` nem alerta operacional. A `alertKey` de `500` nunca deriva do path enviado pelo cliente (rota não casada usa `UNMATCHED_ROUTE`), impedindo que requisições anônimas multipliquem chaves de cooldown no Redis ou disparem alertas `CRITICAL`. Veja [erros de cliente antes do roteamento](../errors/README.md#erros-de-cliente-antes-do-roteamento).

---

## 7. Uploads, Assets e Object Storage (Cloudflare R2)

- **Fronteira de módulo:** somente `api/src/modules/assets/` pode interagir com `IObjectStorage` / SDK S3 / Cloudflare R2.
- **Validação de conteúdo:** nunca confiar apenas em `Content-Type` HTTP ou extensão do nome do arquivo; validar assinatura real do arquivo (`file-type` / magic bytes) e reprocessar/sanitizar imagens via `sharp` quando aplicável.
- **Chaves de storage:** gerar `storage_key` no servidor de forma controlada, rejeitando path traversal (`..`, prefixo `/`) e garantindo a constraint no banco (`CHK_*_storage_key`).
- **Ciclo de vida e limpeza:** módulos consumidores apenas vinculam `asset_id` e marcam `DELETE_PENDING` na mesma transação; a exclusão física ocorre assincronamente no worker (`AssetReconcilerService`).

---

## 8. Injeção, Templates e Processamento Assíncrono

- **SQL:** usar exclusivamente queries parametrizadas (TypeORM repository/QueryBuilder com parâmetros ligados). Nunca interpolar entrada externa em SQL bruto, cláusulas `ORDER BY`, nomes de coluna ou filtros dinâmicos (usar allowlist fechada).
- **Redis / Scripts Lua:** passar chaves via `KEYS` e argumentos via `ARGV` (nunca concatenar input no script) e respeitar hash tags (`{userId}`) quando exigido pelo contrato de cluster.
- **Templates de e-mail:** validar via `npm run email-templates:validate`; placeholders só podem ser `{{ params.<nome> }}` (sem `| safe` nem chaves triplas) e a segurança não depende do escape do provedor.
- **Nome em e-mails:** `first_name` dos e-mails transacionais é entrada de terceiros (cadastro público). Só aceita `USER_FIRST_NAME_REGEX` (2–50 caracteres; letras Unicode, espaço, hífen e apóstrofo; sem `http`/`https`/`www`) em DTO, domínio e schema do contrato do template; dados legados fora da regra usam a saudação neutra `cliente`.
- **Transactional Outbox e BullMQ:** payloads persistidos em `outbox_messages`, `email_messages` ou jobs BullMQ **nunca** devem carregar senhas, tokens utilizáveis em claro, cookies ou secrets.
- **Parâmetros sensíveis de e-mail em repouso:** parâmetros sensíveis de `email_messages.template_params` (hoje, `verification_url` de `email-verification:v1`, que contém o token de uso único) são persistidos como envelope AES-256-GCM `enc:v1:<keyId>:<iv>:<tag>:<ciphertext>`, com AAD `<templateKey>:<templateVersion>:<paramName>`, e removidos ao entrar em estado terminal (`SENT`, `FAILED_PERMANENT`, `CANCELED`). A cifragem é sempre ativa (não há flag de escrita). A chave (`EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY`, 32 bytes em base64) é obrigatória em API e worker (boot falha sem chave válida), é lida só via `ConfigService`, fica no Bitwarden Secrets Manager (projeto `Danfy Production`) e precisa existir nos env files de API e worker. Falha de decifragem encerra a mensagem em `FAILED_PERMANENT` com `EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED`; nunca se registra o valor nem o envelope. Ver [`email-params-encryption`](../specs/notifications/email-params-encryption/specs/requirements.md) e `DB-COMPAT-005` em [`compatibility.md`](../architecture/compatibility.md).
- **Erros e Logs:** `AppExceptionFilter` traduz `DomainError`/`ApplicationError` para códigos estáveis sem expor stack traces, SQL bruto, nomes de constraints internas ou segredos. Logs estruturados devem omitir senhas, tokens, cabeçalhos `Cookie`/`Authorization` e PII desnecessária.

---

## 9. Superfície HTTP, Processos e Supply Chain

- **Headers e CORS:** manter `helmet()` ativo (`hsts: isProduction`) e CORS restrito a `FRONTEND_URL` em produção (nunca `origin: true` ou `*` com `credentials: true` em produção).
- **Documentação Swagger (`/docs`, `/docs-json`, `/docs-yaml`) (`#189`):** montagem condicional em modo **fail-closed** fora de `NODE_ENV=development`, controlada por `SWAGGER_ENABLED` (`true` por padrão somente em `development`; `false` por padrão em `production` e `test`). Quando desabilitado, `configureSwagger` não registra rotas nem gera o documento OpenAPI, respondendo `404` em `/docs`, `/docs-json` e `/docs-yaml`. Em ambientes onde estiver habilitado, manter os contratos documentados alinhados ao comportamento real sem expor metadados internos sensíveis.
- **Separação de processos (`API` vs `Worker`):**
  - o worker não expõe porta HTTP pública;
  - cada processo recebe apenas os secrets mínimos necessários (validados no boot via schema de configuração);
  - variáveis de ambiente são lidas via `ConfigService` / módulos de `api/src/config/`, nunca via `process.env` espalhado pelo código de domínio/aplicação.
- **Imagem de runtime endurecida (`#179`):** `api/Dockerfile` usa build em 3 estágios (`builder`, `prod-deps`, `production`) com `node:24-alpine`, `redis:7-alpine` e `postgres:16` fixados por digest multi-arquitetura (`@sha256:...`), instala dependências com `npm ci --ignore-scripts`, remove `npm`, `npx`, `corepack` e `yarn` do estágio final, mantém `/app/dist` e `/app/node_modules` somente leitura (`root:root`) para o usuário não-root `app` e dispensa exceções do Trivy para o `npm` global. O `.trivyignore` só aceita exceções temporárias, com motivo e validade. O rollout em produção segue o pré-requisito em 2 passos `DEPLOY-COMPAT-001` em [`compatibility.md`](../architecture/compatibility.md).
- **Supply chain de CI/CD (`#177`):** todas as GitHub Actions nos workflows são fixadas por SHA completo de 40 caracteres com `persist-credentials: false` em todos os `actions/checkout`; a Vercel CLI é fixada em `sefaz-relay/package-lock.json` e invocada via `npx --no-install vercel` (sem `npm install --global` em CI); o job dedicado `workflow-security` executa `zizmor` sobre `.github/workflows/` e `.github/dependabot.yml`; e o Dependabot opera com `cooldown` de `7` dias em todos os ecossistemas, incluindo `/sefaz-relay`. Toda alteração em `package.json`, `package-lock.json`, Dockerfiles ou `.github/workflows/` exige revisão de necessidade e permissões mínimas (`permissions:`).
- **Health checks públicos:** `GET /health/liveness` e `GET /health/readiness` são `@IsPublic()` e `@SkipThrottle()` **por decisão** (DEC-004 de `database-availability`): o CD valida a readiness pela URL pública e o heartbeat externo a consulta a cada minuto, então restringi-la à rede interna ou limitá-la por taxa quebraria a operação. A exposição é contida por três controles: resultado em cache curto (`HEALTH_READINESS_CACHE_TTL_MS`, padrão 5 s) com verificação única compartilhada, o que limita o custo a uma verificação real por janela; corpo mínimo (`object`, `status` `ok|error` e `checks` `up|down` para `postgres`, `redis` e `memory_heap`); e **nenhum detalhe interno** (mensagens de driver, hosts, portas, credenciais ou stack). Não adicione indicadores, campos ou integrações externas a esses endpoints sem revisão de segurança.
- **Docker Compose versionado:** publica portas apenas em `127.0.0.1` (API; PostgreSQL, Redis e Redis do BullMQ só em `docker-compose.dev.yml`); o Redis do BullMQ não é publicado no Compose base, `BULLMQ_REDIS_PASSWORD` é obrigatória (o Compose aborta se ausente ou vazia; o Joi exige em `NODE_ENV=production`) e o Redis do BullMQ roda sem `sh -c`, como usuário `redis`. A CI valida as portas via `.github/compose/check-published-ports.sh`.
