---
area: auth
feature: jwt-edge-hardening-and-observability
type: spec-requirements
status: current
issues:
  - https://github.com/danzSTK/personal-finance-backend/issues/67
  - https://github.com/danzSTK/personal-finance-backend/issues/68
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../jwt-secrets-and-token-type/specs/requirements.md
  - ../../../../auth/README.md
  - ../../../../platform/observability/README.md
  - ../../../../security/README.md
---

# Requirements - Invalidação De Cookies E Observabilidade Na Borda JWT

## Estado De Aprovação

Aprovada pelo responsável pelo produto em 2026-12-17. Cobre as issues `#67` e `#68`.

## Contexto

- A autenticação usa JWTs em cookies `HttpOnly` (`accessToken` em `Path=/` e `refreshToken` em `Path=/auth`) validados globalmente por `JwtAuthGuard`.
- Hoje, quando o Passport ou `JwtStrategy` rejeita um token antes do controller (malformado, assinatura inválida, claim obrigatória ausente, `typ` divergente ou revogação definitiva), a API devolve `401`, mas os cookies inutilizáveis permanecem no navegador (pois são `HttpOnly` e o frontend não consegue removê-los).
- Além disso, `AuthController` chama `res.clearCookie` omitindo `httpOnly`, `secure` e `sameSite`, e existe uma checagem defensiva inalcançável em `POST /auth/password/change` (`if (!sessionId)`).
- Por fim, não há telemetria estruturada de baixa cardinalidade distinguindo falhas estruturais/integridade de JWT de expirações normais ou revogações, sem risco de amplificação de logs nem vazamento de PII/credenciais.

## Escopo

- Centralizar a classificação tipada das falhas de autenticação JWT na borda (`JwtAuthGuard` + `JwtStrategy`), sem parsear mensagens textuais de exceções de negócio.
- Limpar os cookies de autenticação (`accessToken` e `refreshToken`) via utilitário centralizado coerente com os atributos de gravação (`httpOnly`, `secure`, `sameSite`, `path`) quando a credencial for definitivamente inválida/revogada, preservando o `refreshToken` em expiração normal do access token (`TOKEN_EXPIRED`) ou ausência de access token (`MISSING_TOKEN`).
- Remover/simplificar a verificação defensiva redundante em `AuthController.changePassword`.
- Emitir métrica de contador de baixa cardinalidade para cada rejeição JWT classificada e log estruturado `warn` controlado (com amostragem/limite de volume por categoria) para anomalias estruturais/integridade/claims ausentes, mantendo política estrita Zero-PII.
- Documentar categorias e orientação inicial de investigação em `docs/platform/observability/` e `docs/auth/`.

## Fora De Escopo

- Criação de alerta operacional automático no Telegram sem baseline prévio de volume (conforme issue `#68`).
- Alteração do contrato HTTP de erro (`401 UNAUTHORIZED`) ou exposição de detalhes internos do motivo de falha ao cliente.
- Alteração de rotas `@IsPublic()` ou do contrato de `POST /auth/refresh`.

## Requisitos

### Invalidação De Cookies (`#67`)

- **R1.** `WHEN` uma rota protegida receber um `accessToken` estruturalmente malformado (`MALFORMED_TOKEN`) ou com assinatura/algoritmo/emissor inválido (`INVALID_SIGNATURE`), `THE SYSTEM SHALL` responder `401` e enviar `Set-Cookie` removendo `accessToken` (`Path=/`) e `refreshToken` (`Path=/auth`).
- **R2.** `WHEN` uma rota protegida receber um `accessToken` com assinatura válida, porém com `typ` inválido (`INVALID_TOKEN_TYPE`) ou sem claim obrigatória (`MISSING_REQUIRED_CLAIM`, ex.: `jti` ou `sub` ausente), `THE SYSTEM SHALL` responder `401` e remover ambos os cookies (`accessToken` e `refreshToken`).
- **R3.** `WHEN` uma rota protegida receber um `accessToken` definitivamente revogado ou inválido para o usuário (`TOKEN_REVOKED`, `CREDENTIAL_VERSION_MISMATCH`, `USER_NOT_FOUND`, `USER_BLOCKED`), `THE SYSTEM SHALL` responder `401` e remover ambos os cookies (`accessToken` e `refreshToken`).
- **R4.** `WHEN` uma rota protegida receber apenas um `accessToken` expirado (`TOKEN_EXPIRED`), sem `accessToken` (`MISSING_TOKEN`) ou ainda não ativo (`TOKEN_NOT_ACTIVE`), `THE SYSTEM SHALL` responder `401` **sem** limpar o cookie `refreshToken`, preservando integralmente o fluxo normal de renovação via `POST /auth/refresh`.
- **R5.** `WHEN` a rota for pública (`@IsPublic()`) ou a autenticação for válida, `THE SYSTEM SHALL` não emitir nenhum `Set-Cookie` de limpeza pela borda do guard.
- **R6.** `WHEN` cookies de autenticação forem gravados ou removidos (no guard ou no `AuthController`), `THE SYSTEM SHALL` usar um único helper centralizado que aplica os mesmos atributos relevantes (`httpOnly: true`, `secure`, `sameSite`, `path`).
- **R7.** `THE SYSTEM SHALL` manter o contrato de `POST /auth/refresh` e remover a checagem defensiva inalcançável de `!sessionId` em `AuthController.changePassword`.

### Observabilidade De Rejeições JWT (`#68`)

- **R8.** `WHEN` uma requisição for rejeitada na borda JWT (`JwtAuthGuard`), `THE SYSTEM SHALL` incrementar o contador `auth_jwt_rejected_total` via `IMetricsRecorder` com labels fechadas e de baixa cardinalidade (`{ reason, tokenKind }`).
- **R9.** `THE SYSTEM SHALL` distinguir de forma estável no mínimo: `missing_token`, `token_expired`, `token_not_active`, `malformed_token`, `invalid_signature`, `invalid_token_type`, `missing_required_claim`, `token_revoked`, `credential_version_mismatch`, `user_not_found`, `user_blocked` e `unknown`.
- **R10.** `WHEN` ocorrer rejeição anômala/estrutural (`malformed_token`, `invalid_signature`, `invalid_token_type` ou `missing_required_claim`), `THE SYSTEM SHALL` emitir log estruturado `warn` (`AUTH_JWT_REJECTED`) protegido por limitador de taxa em memória por categoria (janela fixa, sem amplificação sob flood).
- **R11.** `WHEN` ocorrer expiração normal (`token_expired`) ou ausência de cookie (`missing_token`), `THE SYSTEM SHALL` registrar apenas o contador de métrica (nunca log de segurança nem alerta).
- **R12.** `THE SYSTEM SHALL` proibir estritamente a presença de token, cookie, `jti`, `userId`, e-mail, IP, `User-Agent`, path bruto ou mensagem bruta do JWT em labels de métrica e campos do log `AUTH_JWT_REJECTED`.

## Casos Limite

- **Testes isolados sem `ObservabilityModule`:** dependências de observabilidade em `JwtAuthGuard` devem ser `@Optional()`, degradando silenciosamente sem quebrar testes de módulo isolados.
- **Flood de tokens malformados:** o limitador em memória por `reason` emite no máximo `N` logs por janela (ex.: 10 por minuto por categoria) e descarta o excesso (registrando contagem suprimida no próximo log após a janela), evitando amplificação de disco/stdout.
- **Cookie `accessToken` com string vazia/espaços:** tratado como `MISSING_TOKEN`, nunca limpa `refreshToken`.
- **Token assinado com algoritmo diferente (ex.: `none` ou `HS512`) ou `issuer` divergente:** classificado como `INVALID_SIGNATURE`, limpa ambos os cookies e registra telemetria anômala.

## Critérios De Aceite

- Testes unitários cobrindo todas as categorias do classificador, a política de limpeza de cookies, o rate limiter de logs e a ausência de PII/credenciais na telemetria.
- Testes E2E cobrindo token malformado, assinatura inválida, `typ` trocado, claim obrigatória ausente, token revogado/versão incompatível, expiração normal (confirmando que `refreshToken` permanece intacto e o refresh funciona) e rotas públicas/autenticadas sem `Set-Cookie` indevido.
- Documentação atualizada em `docs/platform/observability/` (significado de cada categoria e orientação de investigação) e `docs/auth/`.
