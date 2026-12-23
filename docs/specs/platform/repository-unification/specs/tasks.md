---
area: platform
feature: repository-unification
type: spec-tasks
status: draft
last_reviewed: 2026-12-23
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Unificação Do Frontend E Do Backend — Tarefas

Cada fase termina com aprovação do usuário.

## Fase 0 - Preparação

- [ ] Fechar as questões abertas e aprovar a spec.
- [ ] Confirmar que o frontend não tem PR aberta nem trabalho local pendente.
- [ ] Registrar a configuração atual da Cloudflare Pages: branch de produção, comando de build, pasta de saída, variáveis e domínio.
- [ ] Criar a tag `pre-unificacao` nos dois repositórios.

## Fase 1 - Ensaio

- [x] Executar a importação em um clone descartável.
- [x] Conferir histórico, mensagens reescritas e build de `web/`.
- [ ] Simular o Release Please com `last-release-sha`.

## Fase 2 - Importação E Instruções

- [ ] Importar `web/` com merge commit.
- [ ] Separar `AGENTS.md` e skills entre raiz, `api/` e `web/`.
- [ ] Fundir as duas skills repetidas.
- [ ] Trocar referências `personal-finance-backend:docs/...` por caminhos locais.
- [ ] Repetir o teste de descoberta nos três agentes.

## Fase 3 - CI

- [ ] Adicionar jobs de `web/` e o job final `CI`.
- [ ] Incluir `web/` no Dependabot.
- [ ] Trocar os checks obrigatórios da ruleset da `main`.

## Fase 4 - Release E Deploy

- [ ] Configurar a versão única no Release Please.
- [ ] Tornar o deploy do backend condicional.
- [ ] Publicar o frontend pelo CD e desligar o deploy automático da Pages.
- [ ] Validar uma release com os dois lados e uma só de frontend.

## Fase 5 - Encerramento

- [ ] Apontar o README do repositório antigo para o novo endereço e arquivá-lo.
- [ ] Atualizar a regra do board e a documentação.

## Fase 6 - Nome Do Repositório (Opcional)

- [ ] Criar a credencial do Tailscale para o nome novo.
- [ ] Renomear, trocar os secrets e executar `Production connectivity`.
- [ ] Atualizar links e remotes locais.
