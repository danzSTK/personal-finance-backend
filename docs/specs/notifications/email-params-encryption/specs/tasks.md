---
area: notifications
feature: email-params-encryption
type: spec-tasks
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/182
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks - Parâmetros Sensíveis De E-mail Cifrados E Descartados

- [x] 1. Abordagem aprovada; chave de produção criada no Bitwarden SM.
- [x] 2. Configuração (variáveis, validação Joi, config tipada, `.env.exemple`).
- [x] 3. Port + implementação AES-256-GCM + lista de parâmetros sensíveis.
- [x] 4. Escrita cifrada no create e dual-read no send com falha permanente.
- [x] 5. Descarte de sensíveis nas transições terminais.
- [x] 6. Migration de dados para linhas terminais.
- [x] 7. Testes unitários, config e integração PostgreSQL.
- [x] 8. Documentação (template, DEC-019, compatibilidade, configuração, schema, segurança).
- [x] 9. Checks, revisão e prova ao vivo (API + worker locais).
- [x] 10. Remoção da flag de escrita (DEC-005): criptografia sempre ativa e chave obrigatória em API e worker.
