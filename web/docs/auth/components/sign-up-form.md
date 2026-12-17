---
area: auth
type: component
status: current
last_reviewed: 2026-12-10
related:
  - ../README.md
  - ../flows/sign-up.md
  - ../decisions/local-password-confirmation.md
  - ../decisions/profile-and-google-start-guards.md
---

# Componentes do sign-up

## Próprios

- `SignUpForm` (organism): RHF, validação, mutation, field errors e redirect.
- `PasswordStrength` (molecule): mostra somente o requisito real de 6–50.
- `signUpSchema` (`utils/validation.ts`): `userName` 3–50 com `[a-zA-Z0-9_-]`, `lastName` 2–255 e `firstName` pelo schema compartilhado (`trim`, 2–50 e regex do backend) também usado por `updateProfileSchema`.

## Compartilhados e cross-feature

- `FormField`: toggle independente e acessível para senha/confirmação.
- `passwordSchema`: também usado por vínculo EMAIL e change-password.
- `buildSignUpDto`: fronteira explícita entre form values e API.
- `LoginPage`, `SocialButton`, `ApiErrorAlert`, atoms e `Toaster` são
  reutilizados pelo conjunto authentication. `SocialButton` ("Continuar com Google")
  desabilita após o clique e reabilita em `pageshow` com `persisted` (bfcache),
  porque o backend amarra o `state` do OAuth ao navegador
  ([DEC-AUTH-016](../decisions/profile-and-google-start-guards.md)).

`SignUpForm` não conhece cookies nem token. `useSignUp` concentra API/store e
`resolvePostAuthRoute` conecta o cadastro à verificação de email.
