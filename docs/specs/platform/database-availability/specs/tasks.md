---
area: platform
feature: database-availability
type: spec-tasks
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/36
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Indisponibilidade De Dependências

- [x] 1. Plano aprovado; Telegram ligado em produção; heartbeat externo ativo (fora do repo).
- [x] 2. Constantes compartilhadas (log events, `MonitoredDependencies`, `OperationalAlertKeys.dependency`).
- [x] 3. Pool com timeouts, retry de boot explícito, `process.exit(1)` no boot.
- [x] 4. Classificador de indisponibilidade + `503 DATABASE_UNAVAILABLE` no filtro.
- [x] 5. Readiness (#178): corpo mínimo, `503`, cache com chamada única, filtro robusto.
- [x] 6. `DependencyHealthMonitor` no worker.
- [x] 7. `PollerBackoff` e gate do monitor nos pollers.
- [x] 8. Testes unitários e integração com Toxiproxy.
- [x] 9. Documentação, inventário de ferramentas e fluxogramas.
- [x] 10. Checks de paridade com a CI, revisão e prova ao vivo (derrubar Postgres local via proxy).
