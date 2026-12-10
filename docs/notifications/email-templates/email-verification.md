---
area: notifications
type: email-template
status: current
related:
  - ../../specs/notifications/email-params-encryption/specs/requirements.md
  - ../../specs/notifications/email-params-encryption/specs/design.md
  - ../../architecture/compatibility.md
template_key: email-verification
template_version: 1
email_type: EMAIL_VERIFICATION
source: api/email-templates/email-verification/v1/template.html
---

# Email Verification

## Identidade

| Campo         | Valor                                                     |
| ------------- | --------------------------------------------------------- |
| Chave         | `email-verification`                                      |
| Versão ativa  | `1`                                                       |
| Tipo          | `EMAIL_VERIFICATION`                                      |
| Categoria     | transacional                                              |
| Trigger       | `user.created` pendente ou reenvio autenticado            |
| Fila/job      | `notifications.email` / `send-email-message`              |
| Fonte HTML    | `api/email-templates/email-verification/v1/template.html` |
| Mapping Brevo | `BREVO_TEMPLATE_EMAIL_VERIFICATION_V1_ID`                 |

O valor do mapping pertence ao ambiente e não faz parte deste contrato.

## Finalidade

Enviar o link de uso único que confirma o endereço de e-mail de uma conta por
credenciais.

## Idempotência

```text
email:verification:challenge:<challengeId>
```

Cada challenge gera no máximo uma intenção. Um reenvio cria outro challenge.

O challenge automático inicial é idempotente por usuário e purpose. Challenges
registram `origin=AUTOMATIC` ou `MANUAL_RESEND`; registros anteriores à migration
e inserts feitos pela imagem anterior durante rollback recebem `LEGACY_UNKNOWN`
para auditoria e compatibilidade.

## Parâmetros V1

| Parâmetro            | Tipo               | Origem                        | Sensível |
| -------------------- | ------------------ | ----------------------------- | -------- |
| `first_name`         | nome válido (2–50) | usuário; fallback seguro      | não      |
| `verification_url`   | URL absoluta       | frontend + token de uso único | sim      |
| `expires_in_minutes` | inteiro positivo   | TTL do challenge              | não      |
| `support_url`        | URL absoluta       | configuração de suporte       | não      |

## Segurança

- `first_name` é entrada de terceiros: o cadastro é público e o e-mail vai ao
  endereço informado, então o campo só aceita nome válido (2 a 50 caracteres de
  letras Unicode separadas por espaço, hífen ou apóstrofo; sem `http`, `https`,
  `www`). Contas legadas com valor fora da regra recebem a saudação neutra
  `cliente` (e a parte local do e-mail só é usada quando também respeita a regra).
  A semântica de escape do provider não é confirmada pelo repositório e não é
  usada como defesa — veja [modelo de templates](./template-model.md#segurança).
- O token completo aparece na URL enviada e não pode ser registrado em logs.
- O challenge guarda `token_hash`. Para o worker assíncrono montar o e-mail, a
  intenção guarda `verification_url` em `email_messages.template_params`; a
  proteção desse valor em repouso está descrita nos itens abaixo (issue #182,
  spec
  [`email-params-encryption`](../../specs/notifications/email-params-encryption/specs/requirements.md)).
- **Cifragem em repouso.** A API sempre persiste `verification_url` como envelope
  `enc:v1:<keyId>:<iv>:<tag>:<ciphertext>` (AES-256-GCM, partes binárias em
  base64url, IV aleatório por valor). O AAD é
  `email-verification:1:verification_url`, então o envelope não pode ser movido
  para outro campo, template ou versão. Somente o worker decifra, na hora do
  envio; o valor em claro existe só em memória até a chamada ao provider.
- **Sem flag.** A criptografia é sempre ativa e `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY`
  é obrigatória em API e worker (boot falha sem chave válida). Durante a
  sobreposição de deploy, um worker anterior à #182 pode enviar o e-mail com link
  quebrado; o usuário recupera pedindo reenvio (risco aceito, DEC-005).
- **Dual-read.** O worker aceita envelope cifrado e valor legado em claro enquanto
  o shim `DB-COMPAT-005` do
  [registro de compatibilidade](../../architecture/compatibility.md) estiver
  ativo.
- **Descarte terminal.** Ao entrar em `SENT`, `FAILED_PERMANENT` ou `CANCELED`, a
  mensagem remove `verification_url` de `template_params` na mesma escrita da
  transição. Uma migration de dados removeu o valor de linhas já terminais.
  Depois do descarte não resta token, em claro ou cifrado, no PostgreSQL.
- **Falha permanente de decifragem.** Chave ausente, `keyId` desconhecido ou
  envelope adulterado encerram a intenção como `FAILED_PERMANENT` com o código
  `EMAIL_TEMPLATE_PARAMS_DECRYPTION_FAILED`, sem chamar o provider e sem retry
  infinito. Repetir não corrige chave errada; o usuário pode pedir reenvio, que
  gera um token novo.
- **Chave.** As variáveis `EMAIL_TEMPLATE_PARAMS_ENCRYPTION_*` estão em
  [Configuração](../../configuration.md). O valor de produção fica no Bitwarden
  Secrets Manager, projeto `Danfy Production`
  (`EMAIL_TEMPLATE_PARAMS_ENCRYPTION_KEY`), e nunca é documentado nem versionado.
  O `danfy-infra` precisa injetá-lo nos env files de API e worker antes do
  deploy.
- Erros e observabilidade podem registrar chave, versão, `keyId` e
  `emailMessageId`, mas nunca os parâmetros, o valor em claro nem o envelope.

## Prazo De Entrega

A intenção define `deliver_before = challenge.expires_at - 5 minutos`. Com token
de 15 minutos, o worker possui até 10 minutos para iniciar a entrega e preserva
uma janela mínima de uso de cinco minutos. Se `deliver_before <= now`, a intenção
vira `CANCELED`, o provider não é chamado e o processor lança o erro terminal do
BullMQ depois de persistir o estado.
