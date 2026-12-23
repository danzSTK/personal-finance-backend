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

Status: proposed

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

## Questões Abertas

1. **Versão:** confirmar DEC-002.
2. **Nome do repositório:** qual, e se a troca será feita.
3. **Prévia por PR:** manter a prévia da interface em cada PR ou publicar somente produção.
4. **Momento:** antes ou depois da recuperação de senha (#190), que altera os dois lados.
