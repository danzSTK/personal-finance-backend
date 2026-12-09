@AGENTS.md

## Notas de Compatibilidade (Claude Code)

Este repositório mantém `AGENTS.md` (na raiz e em `api/src/modules/<modulo>/AGENTS.md`) e `.agents/skills/` como fonte única de verdade compartilhada entre **Codex** e **Claude Code**.

- **Instruções por módulo:** Cada `api/src/modules/<modulo>/` possui um `CLAUDE.md` contendo apenas `@AGENTS.md`, para que o Claude Code carregue o `AGENTS.md` local automaticamente ao ler arquivos do módulo. Esse carregamento só acontece depois que um arquivo do módulo é lido; por isso, antes de **planejar** qualquer mudança em um módulo, leia explicitamente o `AGENTS.md` dele. Regras ficam sempre no `AGENTS.md`, nunca no `CLAUDE.md` do módulo.
- **Skills de terceiros:** o plugin global `fullstack-dev-skills` está desabilitado neste projeto (`.claude/settings.json`); apenas as skills genéricas úteis foram trazidas para `.agents/skills/` (ver `AGENTS.md` → `Skills do Repositório`).
- **Skills compartilhadas:** `.claude/skills` aponta para `.agents/skills`. Use `/danfy-review`, `/security-review`, `/database-review`, `/migration-rollout`, `/platform-errors`, `/modular-documentation`, `/spec-driven-development` e demais skills conforme a tarefa.
- **Revisão de PR / diff:** Para revisão geral, aplique a skill `danfy-review` em conjunto com `## Code Review Rules` de `AGENTS.md`. Quando houver SQL/migrations/ORM entities, aplique também `database-review` e `migration-rollout`. Quando houver novas features, endpoints, auth, uploads, filas ou configuração, aplique também `security-review`.
