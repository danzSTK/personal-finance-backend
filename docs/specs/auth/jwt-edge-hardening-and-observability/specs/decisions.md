---
area: auth
feature: jwt-edge-hardening-and-observability
type: spec-decisions
status: current
issues:
  - https://github.com/danzSTK/personal-finance-backend/issues/67
  - https://github.com/danzSTK/personal-finance-backend/issues/68
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions - Invalidação De Cookies E Observabilidade Na Borda JWT

## DEC-001 - Helper Puro De Cookies Em Vez De Serviço Injetado Em `AuthController`

Status: accepted

Decision:
Centralizar a gravação e limpeza dos cookies em funções puras (`api/src/common/utils/auth-cookies.util.ts`) baseadas em `AUTH_CONSTANTS.cookies`, usadas tanto por `AuthController` quanto por `JwtAuthGuard`.

Reason:
Sete suítes de teste existentes instanciam `AuthController` com lista explícita de providers; um helper puro garante 100% de consistência de atributos (`httpOnly`, `secure`, `sameSite`, `path`) sem acoplar `JwtAuthGuard` (em `shared/`) ao módulo `auth/` nem gerar churn desnecessário em DI.

Impact:
Atributos de criação e remoção de cookies ficam garantidamente idênticos em toda a borda HTTP.

## DEC-002 - Não Criar Alerta Telegram Automático Antes De Baseline

Status: accepted

Decision:
Instrumentar inicialmente apenas métrica de contador (`auth_jwt_rejected_total`) e log estruturado `warn` com limite de volume (`AUTH_JWT_REJECTED`), sem acionar `OperationalAlertService` no Telegram.

Reason:
Alinhado explicitamente à issue `#68`: sem histórico de baseline de tráfego real em produção, um limiar arbitrário causaria fadiga de alertas com ruído de bots/scanners públicos.

Impact:
Observabilidade fica disponível imediatamente no VictoriaLogs/stdout com cardinalidade controlada; limiares de alerta podem ser definidos posteriormente sobre dados reais.

## DEC-003 - Preservar `refreshToken` Em `TOKEN_EXPIRED` E `MISSING_TOKEN` E Não Limpar Cookies Em Erros De Infraestrutura

Status: accepted

Decision:
Limpar `accessToken` e `refreshToken` exclusivamente para categorias de falha definitiva de credencial/sessão; nunca limpar cookies em `TOKEN_EXPIRED`, `MISSING_TOKEN`, `TOKEN_NOT_ACTIVE`, `UNKNOWN` ou erros não-`UnauthorizedException` (ex.: queda temporária do PostgreSQL/Redis).

Reason:
Apagar o `refreshToken` na expiração normal de 15 minutos do `accessToken` ou durante uma falha transitória do banco causaria logout indevido de usuários legítimos.

Impact:
Fluxo normal de renovação (`POST /auth/refresh`) e degradação graciosa (`503 DATABASE_UNAVAILABLE`) permanecem 100% preservados.
