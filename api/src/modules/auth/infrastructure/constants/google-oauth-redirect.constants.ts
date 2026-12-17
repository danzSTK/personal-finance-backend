export const GoogleLoginRedirectErrorCode = {
  ACCOUNT_LINK_REQUIRED: 'account_link_required',
  GOOGLE_EMAIL_NOT_VERIFIED: 'google_email_not_verified',
  GOOGLE_OAUTH_FAILED: 'google_oauth_failed',
} as const;

export type GoogleLoginRedirectErrorCode =
  (typeof GoogleLoginRedirectErrorCode)[keyof typeof GoogleLoginRedirectErrorCode];

export const GoogleLinkRedirectErrorCode = {
  MISSING_STATE: 'missing_state',
  INVALID_STATE: 'invalid_state',
  GOOGLE_PROVIDER_CONFLICT: 'google_provider_conflict',
  GOOGLE_OAUTH_FAILED: 'google_oauth_failed',
} as const;

export type GoogleLinkRedirectErrorCode =
  (typeof GoogleLinkRedirectErrorCode)[keyof typeof GoogleLinkRedirectErrorCode];

export const GOOGLE_OAUTH_REDIRECT_ERROR_QUERY_PARAM = 'error';

export const GoogleOAuthFlows = {
  LOGIN: 'login',
  LINK: 'link',
} as const;

export type GoogleOAuthFlow = (typeof GoogleOAuthFlows)[keyof typeof GoogleOAuthFlows];
