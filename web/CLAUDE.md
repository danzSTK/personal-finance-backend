@AGENTS.md

## Notas de Compatibilidade (Claude Code)

Este repositório mantém `AGENTS.md` (na raiz, em `src/features/<modulo>/AGENTS.md` e em `src/shared/AGENTS.md`) e `.agents/skills/` como fonte única de verdade compartilhada entre **Codex**, **Claude Code** e demais agentes.

- **Instruções por módulo:** o Claude Code não lê `AGENTS.md` nativamente. Por isso, cada módulo com `AGENTS.md` local tem ao lado um `CLAUDE.md` contendo apenas `@AGENTS.md`, que o Claude Code carrega sozinho na primeira vez que um arquivo daquele módulo é lido. Ao planejar ou revisar um módulo antes de abrir qualquer arquivo dele, leia o `AGENTS.md` do módulo explicitamente. Ao criar um novo `AGENTS.md` local, crie junto o `CLAUDE.md` com `@AGENTS.md` — nunca coloque regras nesse arquivo.
- **Skills compartilhadas:** `.claude/skills` é um symlink direto para `../.agents/skills`. Use `/spec-driven-development`, `/modular-documentation`, `/danfy-api-error-handling`, `/frontend-design`, `/danfy-finance-design-system` e `/material-3-ui-guidance` conforme a tarefa. A skill `shadcn` (upstream) tem `user-invocable: false`: não aparece como `/shadcn`, mas é carregada automaticamente pelo agente quando a tarefa envolve shadcn/ui.
- **MCP shadcn:** `.mcp.json` na raiz configura o servidor MCP oficial do shadcn (`npx shadcn@latest mcp`) para o Claude Code consultar registries e exemplos sobre o `components.json` (`radix-rhea`, `radix-ui`, `lucide-react` v1, React 19, `cn`); para tokens Danfy Dark, Atomic Design, Apple HIG e WCAG 2.2, prevalecem `danfy-finance-design-system`, `frontend-design` e `material-3-ui-guidance`.
- **Fonte única de UI:** todos os 55 primitivos ficam exclusivamente em `src/shared/components/ui/` (`src/shared/lib/` mantém apenas `utils.ts` com `cn`).
- **Para editar regras globais:** altere `AGENTS.md` na raiz ou o `AGENTS.md` do módulo correspondente — nunca duplique regras neste arquivo.
