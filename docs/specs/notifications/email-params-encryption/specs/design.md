---
area: notifications
feature: email-params-encryption
type: spec-design
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/182
related:
  - ./requirements.md
  - ./decisions.md
  - ./tasks.md
---

# Design - Parâmetros Sensíveis De E-mail Cifrados E Descartados

## Componentes

| Camada | Componente | Responsabilidade |
|---|---|---|
| Domain | lista de parâmetros sensíveis por template (junto ao contrato de templates) | `email-verification` v1 → `['verification_url']` |
| Domain | `EmailMessage` | transições terminais removem os parâmetros sensíveis (RN-03) |
| Application | port `EmailTemplateParamsCipher` (`encrypt(plain): string`, `decrypt(envelope): string`, `isEnvelope(value): boolean`) | contrato sem `node:crypto` |
| Application | `CreateEmailVerificationMessageUseCase` | sempre cifra os sensíveis antes de criar a entidade |
| Application | `SendEmailMessageUseCase` | decifra envelopes (ou usa legado em claro) antes de `EmailTemplateContractRegistry.parse`; falha → `FAILED_PERMANENT` |
| Infrastructure | `AesGcmEmailTemplateParamsCipher` | AES-256-GCM com `node:crypto` |
| Config | `notifications`/mail config (padrão existente em `api/src/config/`) | chave e id da chave |
| Database | migration de dados | remove `verification_url` de linhas terminais |

Nenhuma mudança de schema (coluna continua `jsonb`). Muda o formato persistido de
um valor dentro do `jsonb`, por isso há shim registrado.

## Envelope

`enc:v1:<keyId>:<iv>:<tag>:<ciphertext>` com partes binárias em base64url.
IV aleatório de 12 bytes por valor, tag GCM de 16 bytes. AAD = `<templateKey>:<templateVersion>:<paramName>`
para impedir mover um envelope para outro campo/template. O prefixo é constante
centralizada.

## Configuração

| Variável | Uso | Validação |
|---|---|---|
| `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY` | chave atual, base64 de 32 bytes | obrigatória em API e worker; precisa decodificar para 32 bytes (validada no boot) |
| `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY_ID` | id gravado no envelope | default `k1`; `[a-z0-9-]{1,16}` |
| `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_PREVIOUS_KEY` / `_PREVIOUS_KEY_ID` | só decifrar após rotação | opcionais, em par |

A criptografia é sempre ativa (DEC-005): não há flag de escrita. API (escrita) e
worker (leitura) precisam da mesma chave. O valor de produção está
no Bitwarden Secrets Manager, projeto `Danfy Production`,
`EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY`.

## Fluxo De Envio

1. Worker carrega a mensagem; se terminal, retorna como hoje.
2. Para cada parâmetro sensível do template: envelope → `decrypt`; valor em claro →
   usa como está (legado); ausente → segue para o `parse` (que falha como hoje).
3. Erro de decifragem → `markFailedPermanent` com código
   `EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED` (centralizado), log sem valor.
4. Parâmetros decifrados existem só em memória até a chamada ao provedor.

## Transições Terminais (RN-03)

`markSent`, `markFailedPermanent` e `cancel` removem os sensíveis de
`props.templateParams`. O repositório já persiste `template_params` na mesma escrita
da transição.

## Migration De Dados (RN-04)

`UPDATE email_messages SET template_params = template_params - 'verification_url'
WHERE status IN ('SENT','FAILED_PERMANENT','CANCELED') AND template_params ? 'verification_url'`,
em lotes se necessário. `down` é no-op documentado (dado descartado por segurança).
Seguir `migration-rollout` e `database-review`.

## Rollout

| Release | API | Worker | Banco |
|---|---|---|---|
| R1 (esta entrega) | sempre cifra; chave obrigatória | dual-read + descarte terminal; chave obrigatória | migration de limpeza |
| R2 (contract) | — | remover leitura em claro quando não houver mensagem não terminal com valor em claro e R1 for o mínimo de rollback | — |

Não há flip: a chave precisa estar nos env files de API e worker antes do deploy
(DEC-005).

Code N (antes de R1) com banco migrado: só perde valores de linhas terminais, que
ele não lê. Code N com envelopes: possível na sobreposição de deploy (API nova
gravando enquanto worker antigo ainda consome); o worker antigo enviaria o
envelope como link quebrado, recuperável por reenvio. Rollback para uma imagem
anterior à #182 quebra mensagens cifradas pendentes. Riscos aceitos em DEC-005.

## Testes

- Unit do cipher: ida e volta, IV diferente a cada chamada, tag/AAD adulterados
  falham, chave com tamanho errado falha, chave anterior decifra.
- Unit dos use cases: create sempre cifra; envio com envelope, com
  legado e com envelope inválido (`FAILED_PERMANENT`, sem chamada ao provedor).
- Unit da entidade: transições terminais removem sensíveis.
- Integração PostgreSQL: após criar não há `token=` no `jsonb`; após
  envio não há `verification_url`; migration limpa linhas terminais e preserva não
  terminais.
- Config spec e `process-config`: chave obrigatória e válida em API e worker; mensagem de erro sem eco da chave.

## Documentação

`docs/notifications/email-templates/email-verification.md` (Segurança),
DEC-019 superado, `docs/architecture/compatibility.md` (shim dual-read e gate de
remoção), `docs/configuration.md` e `.env.exemple` (variáveis), `docs/database/schema.md`
(formato do valor sensível em `template_params`), `docs/security/README.md` §8.

## Pré-Requisito De Deploy

O repositório `danfy-infra` precisa injetar `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY`
(e `_KEY_ID`, se diferente de `k1`) nos env files de API e worker **antes** do
deploy; sem a chave os processos não sobem.
