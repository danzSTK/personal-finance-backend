---
area: operations
type: runbook
status: current
last_reviewed: 2026-12-17
related:
  - ./platform/ci-cd/README.md
  - ./platform/workers/README.md
  - ./configuration.md
  - ./fiscal-notes/reference/sefaz-relay-contract-and-operations.md
---

# Guia de Deploy — VPS (Ubuntu 22.04)

## Visão Geral

Este guia descreve a arquitetura e os requisitos operacionais do host de produção. A implantação da aplicação é automatizada pelo GitHub Actions e pelo executor restrito instalado na VPS; o fluxo completo está em [Releases e entrega contínua](./platform/ci-cd/README.md).

> **⚠️ Pré-requisitos de conhecimento**
>
> Este documento **não** é um tutorial de Docker, Docker Compose ou Linux. Ele pressupõe que você já tem familiaridade básica com:
>
> - Navegação e execução de comandos no terminal Linux
> - Conceitos fundamentais de Docker e Docker Compose (containers, volumes, networks, variáveis de ambiente)
> - Configuração básica de NGINX (server blocks, proxy_pass)
>
> Os comandos listados aqui são sugestões. **Leia e entenda cada um antes de executar.**

A stack é composta por:

| Serviço         | Tecnologia          | Função                                               |
| --------------- | ------------------- | ---------------------------------------------------- |
| API             | NestJS (Node.js 24) | HTTP, casos de uso, producers e escrita da outbox    |
| Worker          | NestJS (Node.js 24) | Outbox, eventos, reconciliação e jobs BullMQ         |
| Banco de dados  | PostgreSQL 16       | Persistência de dados interna com volume nomeado     |
| Cache e sessões | Redis 7             | Cache, sessões e rate limit                          |
| Filas           | Redis 7             | Backend dedicado do BullMQ com política `noeviction` |
| Proxy reverso   | NGINX (host)        | TLS de origem + roteamento de tráfego                |
| SEFAZ BR Relay  | Vercel `gru1` (Node.js 24) | Saída regional (São Paulo) para consultas de NFC-e às SEFAZs; fora da VPS |

---

## Arquitetura

```
Internet
  │
  ▼
Cloudflare — certificado público na borda
  │
  │ HTTPS
  ▼
NGINX (host) — porta 80 → redireciona para HTTPS
              — porta 443 → certificado Cloudflare Origin CA
                  │
                  ▼
           Docker Compose
           ┌────────────────────────────────────────┐
           │  API (NestJS)       — porta 3000       │
           │  Worker (NestJS)    — sem porta HTTP   │
           │  PostgreSQL 16      — porta 5432 int.  │
           │  Redis cache/sessão — porta 6379 int.  │
           │  Redis BullMQ       — porta 6379 int.  │
           └────────────────────────────────────────┘
```

> **Nota:** O NGINX roda diretamente no host (não em container). API, worker, PostgreSQL e os dois Redis rodam em containers na rede interna (`app-network`). A porta do PostgreSQL não é exposta no host; o serviço é acessado internamente pelo hostname `postgres` com `POSTGRES_SSL=false`. A persistência do banco reside no volume nomeado `app_postgresdata`. A API é publicada pelo proxy da Cloudflare e encaminhada ao NGINX com o modo SSL/TLS `Full (strict)`. O Redis de BullMQ deve ficar separado do Redis de cache/sessões para evitar eviction de chaves de jobs.

> Em produção, o Compose é gerenciado pelo executor em `/opt/danfy/backend/compose.production.yml`. O arquivo versionado `docker-compose.dev.yml` adiciona build local e portas de desenvolvimento e não deve participar do deploy.

> **Publicação de portas e senha do BullMQ (Compose versionado):** o `docker-compose.yml` publica no host apenas a API, e somente em `127.0.0.1:3000` (acesso externo via NGINX/Cloudflare); o Redis de BullMQ não publica porta. O `docker-compose.dev.yml` publica PostgreSQL, Redis e Redis do BullMQ apenas em `127.0.0.1`. A CI falha se o Compose renderizado tiver porta publicada fora de loopback (`.github/compose/check-published-ports.sh`). `BULLMQ_REDIS_PASSWORD` é obrigatória: o Compose aborta se estiver ausente ou vazia e, com `NODE_ENV=production`, a aplicação também recusa iniciar sem ela. O Redis de BullMQ inicia sem `sh -c` para que o entrypoint da imagem rebaixe o processo ao usuário `redis`. A orquestração de produção (`compose.production.yml`, no `danfy-infra`) deve seguir as mesmas regras.

---

## Requisitos da VM

| Recurso             | Mínimo recomendado                        |
| ------------------- | ----------------------------------------- |
| Sistema Operacional | Ubuntu 24.04 LTS (x86_64 ou aarch64/ARM64)|
| CPU                 | 1 vCPU / OCPU                             |
| RAM                 | 2 GB (a stack completa com banco usa ~1.5 GB) |
| Disco               | 30 GB (aloca containers e volume de dados) |
| Porta 80            | Aberta no firewall (HTTP)                 |
| Porta 443           | Aberta no firewall (HTTPS)                |

### Software necessário no host

- **Docker** (Engine 24+)
- **Docker Compose** (plugin v2)
- **NGINX**
- **Certificado Cloudflare Origin CA** e sua chave privada instalados fora do repositório

---

## 1. Preparar o servidor

Atualize o sistema e instale as dependências:

```bash
sudo apt update && sudo apt upgrade -y
```

### Instalar Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
newgrp docker
```

Verifique:

```bash
docker --version
docker compose version
```

### Instalar NGINX

```bash
sudo apt install nginx -y
```

---

## 2. Preparar o executor de deploy

O fluxo normal de produção não clona o backend nem compila código na VPS. O host recebe imagens previamente construídas, analisadas e publicadas no GHCR.

O executor versionado no repositório de infraestrutura deve estar instalado em:

```text
/usr/local/sbin/danfy-backend-deploy
```

O usuário remoto `deploy`:

- não pertence ao grupo `docker`;
- acessa o host somente pela rede Tailscale;
- possui `sudo` sem senha restrito ao executor;
- não pode executar comandos Docker arbitrários.

O executor mantém os arquivos Compose, o estado da versão atual e anterior e os env files de API e worker. Provisionamento e atualização desse componente pertencem ao repositório `danfy-infra`.

---

## 3. Configurar variáveis de ambiente

Os env files são mantidos pelo executor fora do checkout da aplicação. Use `.env.exemple` como referência estrutural (atenção: em `NODE_ENV=production`, placeholders como `replace_with_*` do `.env.exemple` são rejeitados no boot) e consulte a [matriz de configuração por processo](./configuration.md) para separar variáveis compartilhadas, somente API e somente worker. As mais críticas são:

```env
# PostgreSQL
POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_USER=seu_usuario
POSTGRES_PASSWORD=senha_forte_aqui
POSTGRES_DB=nome_do_banco
POSTGRES_SSL=false

# Redis
REDIS_PASSWORD=senha_forte_redis

# Redis dedicado para BullMQ
BULLMQ_REDIS_HOST=bullmq-redis
BULLMQ_REDIS_PORT=6379
# obrigatória em produção (não vazia); o Compose também a lê por interpolação
BULLMQ_REDIS_PASSWORD=senha_forte_bullmq
BULLMQ_REDIS_DB=0
BULLMQ_PREFIX=personal-finance

# Worker/outbox
OUTBOX_POLL_INTERVAL_MS=1000
OUTBOX_BATCH_SIZE=25
OUTBOX_CONCURRENCY=5
OUTBOX_LEASE_MS=30000
OUTBOX_LEASE_RENEW_INTERVAL_MS=10000
WORKER_SHUTDOWN_TIMEOUT_MS=30000
WORKER_HEARTBEAT_INTERVAL_MS=10000
WORKER_HEARTBEAT_TTL_MS=30000

# JWT e Autenticação (3 segredos distintos entre si, >= 43 caracteres em produção; ex.: openssl rand -base64 48)
JWT_ACCESS_SECRET=...
JWT_REFRESH_SECRET=...
PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET=...

# Google OAuth
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_CALLBACK_URL=https://api.danfy.app/auth/google/callback
GOOGLE_LINK_CALLBACK_URI=https://api.danfy.app/auth/providers/link/google/callback

# E-mail transacional (Brevo)
MAIL_ENABLED=true
MAIL_PROVIDER=brevo
MAIL_DEFAULT_FROM_EMAIL=contato@danfy.app
MAIL_DEFAULT_FROM_NAME="Danfy"
BREVO_API_KEY=...
BREVO_API_BASE_URL=https://api.brevo.com/v3
BREVO_TEMPLATE_WELCOME_EMAIL_V1_ID=1
BREVO_TEMPLATE_EMAIL_VERIFICATION_V1_ID=2
BREVO_TEMPLATE_PASSWORD_CHANGED_V1_ID=3
BREVO_TEMPLATE_PASSWORD_CHANGE_BLOCKED_V1_ID=4

# Cifragem em repouso dos parâmetros sensíveis de e-mail (API e worker)
# Obrigatória nos dois processos; o boot falha sem a chave. O valor vem do
# Bitwarden Secrets Manager (projeto 'Danfy Production', segredo
# EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY), injetado pelo danfy-infra ANTES do deploy.
EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY=<base64 de 32 bytes>
EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID=k1

# Cloudflare R2
R2_ENDPOINT=...
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_PUBLIC_BUCKET_NAME=...
R2_PRIVATE_BUCKET_NAME=...
R2_PUBLIC_BASE_URL=...

# Aplicação
NODE_ENV=production
PORT=3000
```

> ⚠️ **Nunca** comite o arquivo `.env` no repositório. Ele está listado no `.gitignore`.

Requisitos de boot dos segredos de autenticação em `NODE_ENV=production` (`PROCESS_ROLE=api`):

- Gere **3 segredos distintos dois a dois** (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` e `PASSWORD_CHANGE_RATE_LIMIT_HMAC_SECRET`), cada um com **no mínimo 43 caracteres** (após `trim`):

```bash
openssl rand -base64 48
```

- Valores de placeholder do `.env.exemple` (prefixos `replace_with_`, `example_`, `container-smoke-`, `ci-` ou o segredo padrão de testes) **falham o boot** em `NODE_ENV=production` (sem ecoar o valor nos logs).

### SEFAZ BR Relay (consulta de NFC-e)

A VPS fica em Ashburn (EUA) e a SEFAZ-PI bloqueia IPs estrangeiros; por isso, em produção, as consultas de `fiscal-notes` saem pelo `sefaz-relay` (Vercel `gru1`). No env file de produção da **API** (mantido pelo executor, nunca versionado) defina em conjunto:

```env
FISCAL_NOTES_BR_RELAY_URL=<url publica do relay, sem path>
FISCAL_NOTES_BR_RELAY_SECRET=<segredo do Bitwarden 'Danfy Production', minimo 32 caracteres>
```

Definir apenas uma das duas variáveis impede a API de iniciar. O mesmo segredo precisa existir no projeto Vercel do relay. Habilite essas variáveis somente depois de o relay estar publicado e saudável. Setup inicial, rotação de segredo, deploy e rollback em [SEFAZ Relay: Contrato e Operação](./fiscal-notes/reference/sefaz-relay-contract-and-operations.md).

---

## 4. Implantar a aplicação

O caminho oficial começa com uma GitHub Release estável. O Backend CD:

1. compara `sefaz-relay/`, `api/` e `web/` com o último deploy de cada um e publica somente o que mudou;
2. se `api/` mudou, constrói e analisa as imagens AMD64 e ARM64 e publica um manifest multi-arquitetura; se `web/` mudou, compila o frontend;
3. depois de todos os builds, publica o `sefaz-relay` na Vercel (`gru1`), se ele mudou (job `deploy-sefaz-relay`: testes do relay, deploy via CLI e validação de `/api/v1/health`);
4. valida a política do Environment `production` (somente `main` e `v*`, sem aprovadores: o merge da PR de release é a aprovação) e só prossegue se nenhum job anterior falhou;
5. conecta ao host via Tailscale;
6. chama o executor com imagem por digest, versão e commit;
7. executa migrations e ativa API e worker;
8. valida health checks internos e readiness pública;
9. tenta rollback para `previous` quando apenas o check externo falha;
10. publica o frontend na Cloudflare Pages, se ele mudou, e confere o site público.

Detalhes e critérios da comparação em [Releases e entrega contínua](./platform/ci-cd/continuous-delivery.md). Se o deploy ou o health do relay falhar, a VPS e o frontend não são alterados. O relay mantém contrato `v1` aditivo, compatível com a versão anterior da API.

Não use `git pull`, `docker compose up --build` ou uma tag mutável como mecanismo de atualização. O host executa o artefato aprovado pelo pipeline e identificado por digest.

Para consultar o estado sem implantar:

```bash
sudo -n /usr/local/sbin/danfy-backend-deploy status
```

API e worker usam a mesma imagem, mas commands e `PROCESS_ROLE` distintos. Somente a API publica porta. JWT, OAuth e CSRF pertencem à API; mail e Brevo pertencem ao worker; ambos ainda precisam das configurações compartilhadas de PostgreSQL, Redis, BullMQ, storage e URLs usadas pelas intenções.

> **⚠️ Imagem de produção sem `npm` — pré-requisito no `danfy-infra`:** a imagem de runtime endurecida (`api/Dockerfile`, issue `#179`) remove `npm`, `npx`, `corepack` e `yarn` e mantém `/app/dist` e `/app/node_modules` somente leitura para o usuário `app`. Dentro do container, migrations e verificação de saúde do worker devem invocar `node` diretamente:
>
> - **Migrations:** `node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js`
> - **Healthcheck do worker:** `node dist/worker-health.js` (com `PROCESS_ROLE=worker` no ambiente do serviço)
>
> **Ordem obrigatória de rollout:** antes de publicar uma release com a imagem sem `npm`, atualize `danfy-backend-deploy` e `compose.production.yml` no repositório `danfy-infra` para usar esses comandos `node` diretos e execute `provision-backend-host` na VM. Esses comandos já funcionam nas imagens `v0.4.x`, preservando deploy sem downtime e rollback seguro.

---

## 5. Configurar NGINX como proxy reverso

O NGINX deve ser configurado para:

1. Escutar na porta **80** e redirecionar todo o tráfego para **HTTPS** (301).
2. Escutar na porta **443** com o certificado de origem emitido pela Cloudflare.
3. Fazer `proxy_pass` para `http://localhost:3000` (onde a API está exposta).

### Headers obrigatórios

A aplicação usa o IP do cliente em dois lugares: como **chave do rate limit** (`AuthThrottlerGuard`, incluindo login e cadastro) e no **session tracking** (IP e geolocalização da sessão). Em produção ela roda com `app.set('trust proxy', 1)`: o Express confia em **exatamente um** proxy e `request.ip` passa a ser a **última** entrada de `X-Forwarded-For`, isto é, o endereço que o proxy imediatamente à frente da API viu como origem da conexão.

Consequência: o NGINX que fala com a API precisa garantir que a última entrada de `X-Forwarded-For` seja o IP real do cliente. Ele deve **sobrescrever** o header, nunca repassar o que recebeu.

```nginx
proxy_set_header Host              $host;
proxy_set_header X-Real-IP         $remote_addr;
proxy_set_header X-Forwarded-For   $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;
```

Isso só entrega o IP do cliente se `$remote_addr` **for** o IP do cliente:

- **NGINX na borda (sem CDN ou outro proxy à frente):** `$remote_addr` já é o cliente e o snippet acima basta.
- **CDN ou outro proxy à frente do NGINX (ex.: Cloudflare):** `$remote_addr` é o IP do proxy de borda. Sem correção, todos os clientes que passam pelo mesmo ponto de presença compartilham o mesmo bucket de rate limit, e a sessão registra o IP e a geolocalização da borda. Restaure o IP original com o módulo `real_ip` **antes** do `proxy_set_header`, confiando somente nas faixas oficiais publicadas pelo provedor e no header em que ele envia o IP do cliente:

```nginx
# Um set_real_ip_from por faixa oficial do CDN (IPv4 e IPv6). Nunca use 0.0.0.0/0.
set_real_ip_from <faixa-oficial-do-cdn>;
real_ip_header   <header-do-cdn-com-o-ip-do-cliente>;   # ex.: CF-Connecting-IP na Cloudflare
real_ip_recursive off;
```

Com `real_ip`, `$remote_addr` passa a ser o cliente e o `proxy_set_header X-Forwarded-For $remote_addr;` acima entrega o valor correto para a API. `$proxy_add_x_forwarded_for` também funcionaria nesse caso, porque anexa `$remote_addr` por último, mas o header recebido do cliente continuaria sendo repassado; prefira sobrescrever.

> **Atenção:** `X-Forwarded-For $proxy_add_x_forwarded_for` **sem** `real_ip` não resolve o problema atrás de um CDN: a última entrada é o IP da borda, não o do cliente. E sem nenhum dos headers a API enxerga o IP do proxy/gateway da rede do container (por exemplo, o gateway da bridge do Docker, na faixa `172.x`), e não o do cliente. Nos dois casos o rate limit deixa de isolar clientes e o rastreamento de sessão e a geolocalização perdem sentido. Se a topologia ganhar ou perder um proxy, `trust proxy` e a configuração de `real_ip` precisam ser revisados juntos. A produção segue este desenho no repositório privado de infraestrutura (`danfy-infra`).

Crie o arquivo de configuração do site (exemplo com nome do domínio):

```bash
sudo nano /etc/nginx/sites-available/meu-dominio.conf
```

Após configurar, habilite o site e teste:

```bash
sudo ln -s /etc/nginx/sites-available/meu-dominio.conf /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

## 6. Configurar o certificado de origem da Cloudflare

Crie o certificado no painel da Cloudflare em **SSL/TLS → Origin Server** e inclua os hostnames atendidos pelo NGINX.

Instale o certificado e sua chave privada no host, fora do repositório e com permissões restritas. A configuração do server block deve apontar para esses arquivos:

```nginx
ssl_certificate     /caminho/para/cloudflare-origin.pem;
ssl_certificate_key /caminho/para/cloudflare-origin.key;
```

Depois de configurar:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

No painel da Cloudflare, mantenha o modo SSL/TLS em **Full (strict)**. O certificado de origem protege a conexão Cloudflare → NGINX e não substitui o certificado público apresentado pela borda aos clientes.

Nunca armazene a chave privada no Git. Acompanhe a validade do certificado e planeje sua rotação antes do vencimento.

---

## 7. Health Checks

A API expõe dois endpoints de verificação de saúde, **sem autenticação** e excluídos do rate limiting. Ambos continuam públicos de propósito: o CD valida a readiness pela URL pública e o heartbeat externo os chama a cada minuto (o custo é limitado pelo cache da readiness).

### `GET /health/liveness`

Verifica se o processo da API está **vivo** — ou seja, se o container subiu e está respondendo. Não verifica dependências externas.

```bash
curl https://seu-dominio.com/health/liveness
```

Resposta esperada (`200 OK`):

```json
{ "status": "ok", "info": {}, "error": {}, "details": {} }
```

### `GET /health/readiness`

Verifica se a aplicação está **pronta para receber tráfego**. Checa ativamente:

- Conectividade com o **PostgreSQL** (`SELECT 1`, limite de 1 s)
- Conectividade com o **Redis** (`PING`, limite de 1 s)
- Uso de **memória heap** da API (limite: 300 MB)

```bash
curl https://seu-dominio.com/health/readiness
```

Corpo e status (sempre o mesmo formato, sem mensagens de erro, endereços, portas ou credenciais):

```json
{
  "object": "health.readiness",
  "status": "ok",
  "checks": {
    "postgres": "up",
    "redis": "up",
    "memory_heap": "up"
  }
}
```

| Situação | Status HTTP | `status` | `checks` |
| --- | ---: | --- | --- |
| Todas as verificações passam | `200` | `ok` | todos `up` |
| Qualquer verificação falha | `503` | `error` | o componente que falhou fica `down`; os demais mantêm o resultado |

Semântica:

- O `503` é estável e usa o mesmo corpo do `200`; indisponibilidade da readiness não gera log `UNHANDLED_HTTP_EXCEPTION` nem alerta.
- O resultado fica em **cache de 5 s** (`HEALTH_READINESS_CACHE_TTL_MS`) e chamadas simultâneas sem cache válido compartilham a mesma verificação; 100 chamadas em 1 s geram no máximo uma verificação real.
- A rota continua **pública** porque o CD valida a readiness externamente; o heartbeat externo da VM a consulta a cada minuto via `127.0.0.1`. Veja [Inventário de ferramentas](./platform/observability/reference/tooling.md).
- O liveness não muda.
- Outras rotas que dependem do PostgreSQL respondem `503 DATABASE_UNAVAILABLE` (com `Retry-After: 5`) quando o banco está indisponível; o [alerta de dependência](./platform/observability/flows/dependency-monitoring.md) vem do worker.

> Use o **liveness** para configurar o health check do NGINX ou de um monitor de uptime. Use o **readiness** para validar o deploy e diagnosticar conectividade entre os serviços; para identificar a causa de uma falha, consulte os logs e o [runbook de dependência fora](./platform/observability/flows/runbook-dependency-down.md).

### Worker

O worker não abre endpoint HTTP. O Compose executa dentro do container (com `PROCESS_ROLE=worker` já definido no serviço):

```bash
node dist/worker-health.js
```

O comando verifica PostgreSQL, os dois Redis e o heartbeat da instância, retornando código diferente de zero em falha (a imagem de produção não inclui `npm`). O runbook com consultas e alertas está em [Worker operations](./platform/workers/README.md).

## 8. Rollout E Rollback

Para migrar sem janela sem consumers:

1. aplique migrations compatíveis, quando existirem;
2. publique a imagem única;
3. inicie o worker novo e valide heartbeat, outbox e BullMQ;
4. substitua a API pela root sem consumers;
5. monitore backlog, mensagens `DEAD` e jobs falhos.

Uma sobreposição curta com a versão anterior é tolerada por `SKIP LOCKED`, leases e idempotência. No rollback, pare o worker novo, restaure a imagem anterior e preserve PostgreSQL, Redis cache e Redis BullMQ. Não remova volumes nem limpe filas/outbox. O rollback da API não exige rollback do `sefaz-relay` (contrato aditivo); o relay é revertido de forma independente promovendo o deployment anterior na Vercel (ver [SEFAZ Relay: Contrato e Operação](./fiscal-notes/reference/sefaz-relay-contract-and-operations.md)).

---

## 9. Rotinas de Backup e Operações do PostgreSQL

Com o banco de dados auto-hospedado no Docker Compose, a persistência física reside no volume Docker `app_postgresdata` (`/var/lib/docker/volumes/app_postgresdata/_data`). A integridade, backups periódicos e plano de contingência são administrados diretamente no host e na infraestrutura da VM.

### Backup lógico via `pg_dump`

Para gerar um dump compactado e consistente sem parar a aplicação:

```bash
source /opt/danfy/secrets/backend.env
sudo docker compose -f /opt/danfy/backend/compose.production.yml exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > backup_$(date +%Y%m%d_%H%M%S).dump
```

### Restauração via `pg_restore`

Para restaurar um backup a partir de arquivo `.dump`:

```bash
source /opt/danfy/secrets/backend.env

# 1. Pare a API e o worker para fechar conexões ativas
sudo docker compose -f /opt/danfy/backend/compose.production.yml stop api worker

# 2. Restaure o dump limpando tabelas existentes
cat backup_arquivo.dump | sudo docker compose -f /opt/danfy/backend/compose.production.yml exec -T postgres \
  pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner

# 3. Reinicie os serviços
sudo docker compose -f /opt/danfy/backend/compose.production.yml start api worker
```

### Snapshots de Volume na nuvem (OCI)

Para proteção contra falhas catastróficas de disco na VM Oracle:
- Ative uma **Backup Policy automática** para o Boot Volume no console OCI (frequência diária com retenção mínima de 7 dias);
- Para migração ou manutenção da VM, o volume `app_postgresdata` pode ser exportado com `docker run --rm -v app_postgresdata:/data -v $(pwd):/backup alpine tar czf /backup/postgresdata_backup.tar.gz /data`.

---

## Comandos úteis

| Ação                           | Caminho                                                                  |
| ------------------------------ | ------------------------------------------------------------------------ |
| Consultar o estado implantado  | `sudo -n /usr/local/sbin/danfy-backend-deploy status`                    |
| Validar acesso do GitHub       | workflow manual `production-connectivity.yml`                            |
| Consultar logs de uma release  | artifact `production-deploy-<versão>` no Backend CD                      |
| Implantar uma versão           | fazer merge da PR de release (é a aprovação); o Backend CD implanta o que mudou |
| Restaurar a versão anterior    | executor `rollback previous`, seguindo o procedimento operacional        |
| Investigar o PostgreSQL       | `docker compose exec postgres psql -U <user> -d <db>` no host            |

Operações que alteram o runtime devem passar pelo executor. Não entregue acesso direto ao Docker para o usuário `deploy`.
