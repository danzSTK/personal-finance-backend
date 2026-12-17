---
area: auth
feature: jwt-secrets-and-token-type
type: spec-decisions
status: current
last_reviewed: 2026-12-17
issue: https://github.com/danzSTK/personal-finance-backend/issues/175
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions - Validação De Segredos No Boot E Claim `typ` Nos JWTs

## DEC-001 - Mínimo De 43 Caracteres Apenas Em `NODE_ENV=production`

Status: accepted

Decision:
Exigir mínimo de `43` caracteres (~256 bits em base64url) e bloqueio de prefixos placeholder apenas quando `NODE_ENV=production` e `PROCESS_ROLE=api`, mantendo `min(32)` e obrigatoriedade de `JWT_ACCESS_SECRET !== JWT_REFRESH_SECRET` em `development` e `test`.

Reason:
Preserva compatibilidade com ambientes locais e fixtures de teste (como `container-smoke.env` e `process-config.integration-spec.ts` que rodam em `NODE_ENV=test`) enquanto falha fechado em produção.

Impact:
Produção exige segredos com alta entropia (ex.: `openssl rand -base64 48`), distintos entre si e sem prefixos de exemplo.

## DEC-002 - Claim `typ` No Payload (Não Apenas No Header) Com Tolerância Transitória `DB-COMPAT-008`

Status: accepted

Decision:
Emitir `typ: 'access' | 'refresh'` no payload JWT (consistente com `jti`, `fid`, `credentialVersion`) e tolerar `typ === undefined` durante a janela de transição de pelo menos `14` dias (`DB-COMPAT-008`), rejeitando imediatamente qualquer `typ` presente com valor divergente ou desconhecido.

Reason:
`passport-jwt` entrega o payload decodificado diretamente em `validate(request, payload)` sem expor o header JOSE; colocar `typ` no payload mantém a verificação simples, auditável e 100% compatível com Code N (que ignora claims desconhecidas no payload).

Impact:
Deploy e rollback ocorrem sem logout em massa; após pelo menos `14` dias do deploy em produção e sem Code N em `previous.env`, uma release R2 pode tornar `typ` obrigatório.
