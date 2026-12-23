---
area: platform
feature: repository-unification
type: spec-decisions
status: draft
last_reviewed: 2026-12-23
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Unificação Do Frontend E Do Backend — Decisões

## DEC-001 - Um Repositório Com Projetos Independentes

Status: proposed

Decision:
Manter `api/`, `web/` e `sefaz-relay/` lado a lado, sem ferramenta de monorepo e sem código compartilhado.

Reason:
Uma pessoa mantém os dois lados, que mudam juntos quando o contrato muda. Repositórios separados compensam com times, ritmos ou permissões diferentes, o que não ocorre aqui.

Impact:
CI e deploy precisam distinguir as pastas alteradas.

## DEC-002 - Versão Única De Produto

Status: accepted (2026-12-23)

Decision:
Usar uma versão para API e interface. Cada lado só é publicado quando muda.

Alternatives:
- **Versões separadas (`web-v1.8.0` e `api-v1.3.0`):** mostram exatamente o que mudou, mas exigem dois changelogs, duas PRs de release e uma tabela de compatibilidade.
- **Versão única com deploy sempre dos dois lados:** mais simples, mas recria a API por mudança visual.

Reason:
As versões já são mantidas alinhadas à mão, e a tela de novidades já mostra uma versão de produto. O usuário final vê um produto só.

Impact:
Após uma release só de interface, produção pode ter interface `v0.5.1` e API `v0.5.0`. É o estado esperado; a versão de cada lado precisa ser consultável.

## DEC-003 - Renomear O Repositório Em Etapa Separada

Status: proposed

Decision:
Renomear somente depois da unificação estável, mantendo o nome da imagem no GHCR.

Reason:
A troca afeta a autorização do deploy. Fazer as duas mudanças juntas dificultaria identificar a causa de uma falha.

## DEC-004 - Sem Prévia Da Interface Por PR

Status: accepted (2026-12-23)

Decision:
O CD publica somente produção. A prévia que a Cloudflare Pages gera hoje em cada PR do frontend deixa de existir.

Reason:
O mantenedor não usa a prévia, e mantê-la exigiria publicar cada PR pelo CD.

Impact:
A validação visual acontece no ambiente local antes do merge.

## DEC-005 - Unificar Antes Da Recuperação De Senha

Status: accepted (2026-12-23)

Decision:
Executar a unificação antes da #190.

Reason:
A #190 altera API e interface. Com o repositório único, ela usa uma issue e uma PR.

## DEC-006 - Nome Do Repositório

Status: accepted (2026-12-23)

Decision:
O repositório passa a se chamar `danfy` na Fase 6. "Personal Finance App" fica na descrição.

Reason:
É o nome da marca, combina com `danfy.app` e `danfy-infra`, é curto e não limita o produto.

## Questões Abertas

1. **Aprovação antes da produção:** o merge da PR de release publica direto, porque o Environment `production` não exige revisor. Sugestão: manter.
2. **CI obrigatória na `develop`:** hoje somente a `main` bloqueia merge com CI vermelha. Sugestão: exigir também na `develop`.
