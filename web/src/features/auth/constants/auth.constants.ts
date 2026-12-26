import type { AuthSessionEndReason, SignInNotice } from '../types/oauth.types'

const SETTINGS_BASE_ROUTE = '/settings'

export const SETTINGS_SECTION_PATHS = {
  account: 'account',
  security: 'security',
  notifications: 'notifications',
  preferences: 'preferences',
} as const

export const AUTH_ROUTES = {
  login: '/login',
  signUp: '/sign-up',
  dashboard: '/dashboard',
  budgets: '/budgets',
  accounts: '/accounts',
  categories: '/categories',
  transactions: '/transactions',
  fiscalNotes: '/fiscal-notes',
  notifications: '/notifications',
  emailVerification: '/verification-email',
  emailVerificationPending: '/email-verification-pending',
  settings: SETTINGS_BASE_ROUTE,
  settingsAccount: `${SETTINGS_BASE_ROUTE}/${SETTINGS_SECTION_PATHS.account}`,
  settingsSecurity: `${SETTINGS_BASE_ROUTE}/${SETTINGS_SECTION_PATHS.security}`,
  settingsNotifications: `${SETTINGS_BASE_ROUTE}/${SETTINGS_SECTION_PATHS.notifications}`,
  settingsPreferences: `${SETTINGS_BASE_ROUTE}/${SETTINGS_SECTION_PATHS.preferences}`,
  authCallback: '/auth/callback',
  linkProviderCallback: '/auth/link',
  signInAlias: '/sign-in',
} as const

export const AUTH_QUICK_ACTION_ROUTES = {
  income: `${AUTH_ROUTES.transactions}?view=INCOME&create=INCOME`,
  expense: `${AUTH_ROUTES.transactions}?view=EXPENSE&create=EXPENSE`,
  transfer: `${AUTH_ROUTES.transactions}?view=TRANSFER&create=TRANSFER`,
  fiscalNote: `${AUTH_ROUTES.transactions}?view=EXPENSE&create=FISCAL_NOTE`,
  category: `${AUTH_ROUTES.categories}?create=EXPENSE`,
} as const

export const AUTH_API_ENDPOINTS = {
  signUp: '/auth/sign-up',
  signIn: '/auth/sign-in',
  me: '/users/me',
  markChangelogSeen: '/users/me/changelog-seen',
  refresh: '/auth/refresh',
  logout: '/auth/logout',
  emailVerificationConfirm: '/auth/email-verification/confirm',
  emailVerificationResend: '/auth/email-verification/resend',
  emailVerificationResendStatus: '/auth/email-verification/resend/status',
  sessions: '/auth/sessions',
  userAvatar: '/users/me/avatar',
  username: '/users/me/username',
  usernameAvailability: (username: string) =>
    `/users/usernames/${encodeURIComponent(username)}/availability`,
  linkEmail: '/auth/providers/link/email',
  passwordChange: '/auth/password/change',
  passwordChangeStatus: '/auth/password/change/status',
  loginGoogle: '/auth/google',
  linkGoogle: '/auth/providers/link/google',
} as const

export const AUTH_QUERY_KEYS = {
  user: ['user'] as const,
  sessions: ['sessions'] as const,
  emailVerificationResendStatus: [
    'auth',
    'email-verification',
    'resend-status',
  ] as const,
  passwordChangeStatus: ['auth', 'password-change', 'status'] as const,
  usernameAvailability: (username: string) =>
    ['user', 'username-availability', username] as const,
}

export const AUTH_USER_STATUS = {
  active: 'ACTIVE',
  pendingEmailVerification: 'PENDING_EMAIL_VERIFICATION',
  blocked: 'BLOCKED',
  pendingProfile: 'PENDING_PROFILE',
} as const

export const AUTH_WINDOW_MESSAGES = {
  googleLinkSuccess: 'auth:google-link-success',
  googleLinkError: 'auth:google-link-error',
  emailVerificationRequired: 'auth:email-verification-required',
} as const

export const AUTH_UI_STORAGE_KEYS = {
  sidebarCollapsed: 'auth:sidebar-collapsed',
  signInNotice: 'auth:sign-in-notice',
  googleSignInDestination: 'auth:google-sign-in-destination',
} as const

export const AUTH_TAB_SYNC = {
  channelName: 'danfy:auth',
  refreshLockName: 'danfy:auth:refresh',
} as const

export const AUTH_TAB_MESSAGE_TYPES = {
  sessionRefreshed: 'session-refreshed',
  sessionEnded: 'session-ended',
} as const

export const AUTH_SESSION_END_REASONS = {
  security: 'security',
} as const satisfies Record<AuthSessionEndReason, AuthSessionEndReason>

export const SIGN_IN_NOTICES = {
  sessionEndedSecurity: 'session-ended-security',
  googleAccountLinkRequired: 'google-account-link-required',
  googleEmailNotVerified: 'google-email-not-verified',
  googleOauthFailed: 'google-oauth-failed',
  googleSignInFailed: 'google-sign-in-failed',
} as const satisfies Record<string, SignInNotice>

export const SIGN_IN_NOTICE_COPY: Record<
  SignInNotice,
  { title: string; description: string }
> = {
  [SIGN_IN_NOTICES.sessionEndedSecurity]: {
    title: 'Sua sessão foi encerrada por segurança',
    description: 'Entre novamente para continuar.',
  },
  [SIGN_IN_NOTICES.googleAccountLinkRequired]: {
    title: 'Entre com e-mail e senha',
    description: 'Depois, vincule o Google em Configurações > Segurança.',
  },
  [SIGN_IN_NOTICES.googleEmailNotVerified]: {
    title: 'E-mail do Google não verificado',
    description:
      'Seu e-mail do Google não está verificado. Verifique-o no Google ou entre com e-mail e senha.',
  },
  [SIGN_IN_NOTICES.googleOauthFailed]: {
    title: 'Falha no login com Google',
    description:
      'Não foi possível concluir o login com Google. Tente novamente.',
  },
  [SIGN_IN_NOTICES.googleSignInFailed]: {
    title: 'Falha no login com Google',
    description: 'Não foi possível concluir o acesso. Tente novamente.',
  },
}

/** Códigos `?error=` de `/auth/callback` documentados em `oauth-google.md`. */
export const GOOGLE_CALLBACK_ERROR_NOTICES: Readonly<
  Record<string, SignInNotice>
> = {
  account_link_required: SIGN_IN_NOTICES.googleAccountLinkRequired,
  google_email_not_verified: SIGN_IN_NOTICES.googleEmailNotVerified,
  google_oauth_failed: SIGN_IN_NOTICES.googleOauthFailed,
}

export const GOOGLE_LINK_ERROR_MESSAGES = {
  missing_state: 'Sessão de vínculo inválida. Tente novamente.',
  invalid_state: 'Sessão de vínculo expirada. Tente novamente.',
  google_provider_conflict:
    'Esta conta Google já está vinculada a outro usuário.',
  google_oauth_failed:
    'Não foi possível concluir o vínculo com o Google. Tente novamente.',
} as const

export const DEFAULT_API_BASE_URL = 'http://localhost:3000'
