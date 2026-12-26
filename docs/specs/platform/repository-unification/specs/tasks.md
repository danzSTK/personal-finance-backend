---
area: platform
feature: repository-unification
type: spec-tasks
status: current
last_reviewed: 2026-12-26
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Unificação Do Frontend E Do Backend — Tarefas

Cada fase termina com aprovação do usuário.

## Fase 0 - Preparação

- [x] Fechar as questões abertas e aprovar a spec.
- [x] Confirmar que o frontend não tem PR aberta nem trabalho local pendente (repetir no dia da importação).
- [x] Registrar a configuração atual da Cloudflare Pages: branch de produção, comando de build, pasta de saída, variáveis e domínio.
- [x] Criar a tag `pre-unificacao` nos dois repositórios.

## Fase 1 - Ensaio

- [x] Executar a importação em um clone descartável.
- [x] Conferir histórico, mensagens reescritas e build de `web/`.
- [x] Simular o Release Please com `last-release-sha`.

## Fase 2 - Importação E Instruções

- [x] Confirmar que a `develop` não tem `feat`, `fix`, `perf` ou `revert` sem release. Se tiver, publicar antes.
- [x] Congelar o repositório antigo: a partir da importação, mudança de frontend só em `web/`.
- [x] Importar `web/` com merge commit.
- [x] Definir `last-release-sha` com o commit da importação, antes de promover para `main`.
- [x] Adicionar os jobs de `web/` na mesma entrega, para nenhuma mudança de frontend passar sem teste.
- [x] Separar `AGENTS.md` e skills entre raiz, `api/` e `web/`.
- [x] Decidir sobre as duas skills repetidas (DEC-011: ficam separadas).
- [x] Trocar referências `personal-finance-backend:docs/...` por caminhos locais.
- [x] Repetir o teste de descoberta nos três agentes.

## Fase 3 - CI

- [x] Criar o job final `CI` e exigi-lo na `develop` e na `main` (feito antes da unificação).
- [x] Incluir `web/` no Dependabot.
- [x] Incluir as pastas de `web/` na validação do título da PR.

## Fase 4 - Release E Deploy

- [x] Configurar a versão única no Release Please.
- [x] Tornar os deploys do relay e do backend condicionais, ignorando a troca de versão nos `package.json`.
- [x] Testar a detecção com release só de `web/`, só de `api/` e só de `sefaz-relay/`.
- [x] Corrigir `continuous-delivery.md`, que cita uma aprovação manual do Environment `production` que não está configurada.
- [x] Adicionar o deploy do frontend ao CD e criar o Environment `web-production`.
- [x] Cadastrar o secret `CLOUDFLARE_API_TOKEN` no Environment `web-production`.
- [x] Desligar o deploy automático da Pages antes da primeira release com o frontend no CD.
- [x] Validar uma release com os dois lados (`v0.4.4`: API e frontend publicados, relay pulado).
- [ ] Validar uma release só de frontend.

## Fase 5 - Encerramento

- [ ] Apontar o README do repositório antigo para o novo endereço e arquivá-lo.
- [x] Atualizar a regra do board e a documentação.
- [x] Remover `last-release-sha` do Release Please depois da primeira release unificada.

## Fase 6 - Nome Do Repositório (Opcional)

- [ ] Criar a credencial do Tailscale para o nome novo.
- [ ] Renomear, trocar os secrets e executar `Production connectivity`.
- [ ] Atualizar links e remotes locais.
