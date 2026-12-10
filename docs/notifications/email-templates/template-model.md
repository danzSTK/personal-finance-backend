---
area: notifications
type: email-template-model
status: current
related:
  - ./README.md
  - ./design-system.md
  - ../../platform/email/README.md
  - ../../database/schema.md
---

# Modelo Dos Templates De E-mail

## Identidade

Um template é identificado por:

```text
template_key + template_version
```

Exemplo: `welcome-email:v1`.

A chave descreve a finalidade lógica. A versão fixa o conteúdo e o contrato de
parâmetros usados por uma intenção. Nenhum desses campos contém referência à
Brevo.

## Fontes Do Contrato

| Artefato                                      | Responsabilidade                                   |
| --------------------------------------------- | -------------------------------------------------- |
| `email-template.contract.ts`                  | chaves, versões e tipos TypeScript                 |
| `email-template-contract.registry.ts`         | schemas Zod e validação runtime                    |
| `api/email-templates/<key>/vN/template.html`  | HTML puro da versão                                |
| `docs/notifications/email-templates/<key>.md` | finalidade, origem e segurança                     |
| configuração de mail                          | mapping da referência lógica para o provider ativo |

Os quatro primeiros artefatos devem mudar juntos. O ID externo fica somente na
configuração da infraestrutura.

## Ciclo De Vida

1. Registrar chave, versão, tipo e schema.
2. Criar o HTML no diretório versionado.
3. Executar `npm run email-templates:validate` a partir de `api/`.
4. Documentar parâmetros, origem, sensibilidade e idempotência.
5. Publicar a versão no provider pelo processo operacional vigente.
6. Configurar o ID retornado na variável de ambiente da mesma versão.
7. Ativar a versão para novas intenções.

Uma versão publicada é imutável. Alterações de conteúdo entregue, assunto,
semântica ou placeholders exigem `vN+1` e novo mapping. Intenções persistidas
continuam usando sua versão original.

## Validação

A criação da intenção valida os parâmetros antes do `INSERT`. O worker repete a
validação depois de carregar o JSONB e antes do provider.

O validador de fontes exige:

- contrato para todo HTML e HTML para todo contrato;
- igualdade entre placeholders `params.*` e parâmetros declarados;
- doctype, `lang="pt-BR"`, título e preheader;
- tabelas de apresentação e texto alternativo nas imagens;
- ausência de `script`, `form` e `iframe`.

Falha de contrato ou mapping é permanente para a intenção. Falha temporária do
provider continua retentável.

## Persistência

`email_messages` guarda:

- chave e versão lógica;
- destinatário;
- parâmetros validados;
- idempotência e estado operacional;
- prazo opcional `deliver_before` para impedir uma tentativa sem utilidade;
- provider e message id somente como resultado do envio.

O banco não guarda HTML nem ID externo do template.

## Segurança

- Não registrar HTML ou valores de parâmetros em logs.
- Não usar senha, hash, cookie, JWT, JTI ou credenciais como parâmetro.
- Aceitar somente URLs web absolutas com protocolo `https` ou `http`; templates
  reais devem usar `https`.
- Marcar links com bearer token como sensíveis.
- Manter mappings e API keys em configuração de ambiente.
- Entrada controlada por terceiros nunca vai a um placeholder como texto livre.
  `first_name` (todos os templates) só aceita nome válido: 2 a 50 caracteres de
  letras Unicode separadas por espaço, hífen ou apóstrofo, sem `http`, `https` ou
  `www` (`USER_FIRST_NAME_REGEX`; ver
  [invariantes de users](../../users/reference/invariants.md)). O schema do contrato
  rejeita qualquer outro valor com `PARAMS_INVALID`. Para dados legados fora da
  regra, os use cases montam a saudação neutra `cliente` e não definem nome de
  destinatário, em vez de falhar o envio.
- A allowlist é estrita só na criação. No envio, `parseForDelivery` relê
  `template_params` já persistidos e substitui um `first_name` fora da regra
  (ex.: parte local do e-mail `john.doe` gravada por versão anterior) por `cliente`
  em vez de marcar a mensagem como `FAILED_PERMANENT` e perder o link. Compatibilidade
  registrada em [`DB-COMPAT-006`](../../architecture/compatibility.md).
- Não depender do escape do provider: a Brevo hospeda o HTML e o repositório não
  confirma se `{{ params.* }}` escapa HTML. O validador de fontes só aceita
  placeholders no formato `{{ params.<nome> }}` (sem filtros como `| safe` nem
  chaves triplas), e a allowlist de `first_name` impede marcação e URLs por construção.

`email-verification:v1` declara `verification_url` como parâmetro sensível: o valor
é persistido como envelope AES-256-GCM (com a escrita cifrada habilitada) e
descartado ao entrar em estado terminal. Detalhes em
[Email Verification](./email-verification.md#segurança).
