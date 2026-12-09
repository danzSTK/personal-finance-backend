---
area: accounts
type: operations
status: current
related:
  - ../../database/migration-rollout.md
  - ../../architecture/compatibility.md
---

# Operações Do Catálogo De Account Templates

Execute a partir de `api/`. Nenhum comando abaixo roda no startup normal.

```bash
npm run account-templates:curate
npm run account-templates:seed
```

`curate` consulta BrasilAPI v1, confere os dez registros versionados, baixa apenas SVGs do prefixo HTTPS allowlisted, valida conteúdo/checksum e publica no bucket público configurado sob `banking-institutions-icons/`. Ele exige credenciais de Object Storage e rede. Mudança de checksum interrompe o processo; não sobrescreve objeto sem revisão.

`seed` não usa rede nem Object Storage. Ele faz upsert transacional dos dez templates a partir do catálogo commitado e preserva desativação operacional existente.

**Histórico (`DB-COMPAT-002` — `RETIRED`):** o comando de reconciliação de contas legadas sem `template_id` foi removido na `v0.3.0` (Fase 1) após o endurecimento `accounts.template_id SET NOT NULL` (`1789100100000-ContractAccountsTemplateIdNotNull`). Caso algum ambiente pré-`v0.3.0` ainda possua linhas com `template_id IS NULL`, a reconciliação deve ser concluída na imagem `v0.2.0` antes do upgrade. Na `v0.4.0` (Fase 2), a migration `1789400000000-ContractAccountsDropLegacyVisualColumns` concluiu o `DROP COLUMN` físico de `accounts.color` e `accounts.icon`, encerrando `DB-COMPAT-002` como `RETIRED`. Rollback da `v0.4.0` para `v0.3.0` troca apenas a imagem e não reverte migrations.
