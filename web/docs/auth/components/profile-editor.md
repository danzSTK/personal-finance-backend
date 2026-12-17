---
area: auth
type: component
status: current
last_reviewed: 2026-12-10
related:
  - ../README.md
  - ../flows/manage-profile.md
  - ../decisions/separate-profile-operations.md
  - ../decisions/profile-and-google-start-guards.md
---

# Editor de perfil

- `AccountProfileForm` (organism) coordena os formulários de nomes/username,
  availability, mutations e diálogos de avatar.
- `AvatarActionMenu`, `AvatarCameraDialog` e `AvatarCropDialog` separam captura,
  ajuste e confirmação.
- `updateProfileSchema` e `updateUsernameSchema` são donos da validação local;
  `updateProfileSchema` reutiliza o schema compartilhado de `firstName` do
  cadastro (`trim`, 2–50 e regex do backend), e por isso um nome antigo inválido
  mostra o erro de campo ao salvar até ser corrigido.
- `useUser`, mutations de profile/username/avatar e `useAuthStore` mantêm API,
  cache e shell sincronizados.
- `FormField`, avatar UI, dialogs, buttons e `ApiErrorAlert` são shared.

O frontend usa somente a URL pronta retornada; não conhece bucket, key ou
storage lifecycle. Componentes de captura não fazem upload diretamente.
