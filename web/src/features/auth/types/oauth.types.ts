export type OAuthProvider = 'google';

export type SignInNotice =
  | 'session-ended-security'
  | 'google-account-link-required'
  | 'google-email-not-verified'
  | 'google-oauth-failed'
  | 'google-sign-in-failed';

export type AuthSessionEndReason = 'security';

export interface OAuthState {
  provider: OAuthProvider;
  redirectUrl: string;
  state: string;
}

export interface OAuthCallbackParams {
  error?: string;
  error_description?: string;
}

export interface LinkProviderCallbackParams {
  success?: 'google';
  error?:
    | 'missing_state'
    | 'invalid_state'
    | 'google_provider_conflict'
    | 'google_oauth_failed'
    | string;
}
