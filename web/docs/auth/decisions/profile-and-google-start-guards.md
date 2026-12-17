---
area: auth
type: decision
status: current
last_reviewed: 2026-12-10
decision-id: DEC-AUTH-016
decision-status: accepted
related:
  - ../README.md
  - ../flows/sign-up.md
  - ../flows/manage-profile.md
  - ../flows/oauth-google.md
  - ../flows/link-providers.md
  - ../components/sign-up-form.md
  - ../components/profile-editor.md
  - ../components/sign-in-form.md
  - ../components/security-provider-controls.md
  - ./separate-profile-operations.md
  - ../../specs/auth/auth-error-contract-v2/specs/decisions.md
---

# DEC-AUTH-016: Validação de `firstName` espelhada do backend e botões Google desabilitados após o clique

## Problema

O backend passou a rejeitar com `400 VALIDATION_ERROR` um `firstName` fora de `trim` + 2–50 caracteres + `/^(?!.*\b(?:https?|www)\b)[\p{L}\p{M}]+(?:[ '’-][\p{L}\p{M}]+)*$/iu` (#180) e um `userName` de cadastro fora de 3–50 com `/^[a-zA-Z0-9_-]+$/`. O frontend validava só tamanho (`userName` até 100 e sem hífen), então entradas inválidas só falhariam depois do envio, e contas antigas com nome inválido descobririam a regra apenas ao salvar o perfil. Separadamente, o backend (#170) amarra o `state` do OAuth Google (login e vínculo) ao navegador: uma segunda largada invalida a primeira, que termina em `error=google_oauth_failed`.

## Decisão

1. **Espelhar a regra de `firstName` no cliente.** Um schema Zod compartilhado (`trim`, 2–50, mesma regex com flags `iu`, mensagem "Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres") é usado por `signUpSchema` e `updateProfileSchema`. `signUpSchema.userName` passa a 3–50 com `[a-zA-Z0-9_-]`. `lastName` (2–255) e `updateUsernameSchema` não mudam. O `400 VALIDATION_ERROR` do servidor continua sendo aplicado ao campo por `applyApiFieldErrors` como rede de segurança: o backend segue sendo a autoridade. O frontend não corrige nomes antigos; o schema valida o formulário inteiro, então a conta antiga funciona e só vê o erro de campo ao salvar o perfil.
2. **Desabilitar, e não "debounce", os botões "Continuar com Google" (`SocialButton`) e "Vincular Google" (`SecuritySettings`)** a partir do primeiro clique, reabilitando-os em `pageshow` com `persisted === true` (restauração do bfcache). `/auth/link?error=invalid_state` mantém a mensagem existente.

## Consequência

- O usuário vê o erro de nome/username antes do envio, com a mesma mensagem no cadastro e no perfil, e sem round-trip.
- A regra existe em dois lugares e precisa acompanhar `api/src/common/models/constants/user.constants.ts` do backend; uma divergência vira `400` tratado em campo, não falha muda.
- Alternativas descartadas: só mapear o `400` (erro tardio e copy diferente por tela); mensagens por tipo de falha (obrigaria reimplementar a regex em ramos); debounce/timeout (só protege uma janela de tempo e adivinha a duração da navegação, enquanto o bfcache é o sinal confiável de que a página voltou).
- O estado desabilitado é local ao componente. Sem o reset por `pageshow`, o botão ficaria preso após voltar do consentimento do Google. Duas abas do mesmo navegador iniciando OAuth em paralelo continuam invalidando uma à outra (recuperável por "tentar de novo").
- Detalhamento e histórico em [`DEC-012` e `DEC-013`](../../specs/auth/auth-error-contract-v2/specs/decisions.md).
