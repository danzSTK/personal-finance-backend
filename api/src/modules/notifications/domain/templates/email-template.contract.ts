export const EmailTemplateKey = {
  WELCOME: 'welcome-email',
  EMAIL_VERIFICATION: 'email-verification',
  PASSWORD_CHANGED: 'password-changed',
  PASSWORD_CHANGE_BLOCKED: 'password-change-blocked',
} as const;

export type EmailTemplateKey = (typeof EmailTemplateKey)[keyof typeof EmailTemplateKey];

export const EmailTemplateVersion = {
  V1: 1,
} as const;

export interface WelcomeEmailV1Params extends Record<string, unknown> {
  first_name: string;
  dashboard_url: string;
  support_url: string;
  support_url_label: string;
  preferences_url: string;
}

export interface EmailVerificationV1Params extends Record<string, unknown> {
  first_name: string;
  verification_url: string;
  expires_in_minutes: number;
  support_url: string;
}

export interface PasswordChangedV1Params extends Record<string, unknown> {
  first_name: string;
  changed_at: string;
  ip_address: string;
  location: string;
  browser: string;
  operating_system: string;
  device: string;
  support_url: string;
}

export interface PasswordChangeBlockedV1Params extends Record<string, unknown> {
  first_name: string;
  blocked_until: string;
  ip_address: string;
  location: string;
  browser: string;
  operating_system: string;
  device: string;
  support_url: string;
}

export interface EmailTemplateParamsMap {
  [EmailTemplateKey.WELCOME]: {
    1: WelcomeEmailV1Params;
  };
  [EmailTemplateKey.EMAIL_VERIFICATION]: {
    1: EmailVerificationV1Params;
  };
  [EmailTemplateKey.PASSWORD_CHANGED]: {
    1: PasswordChangedV1Params;
  };
  [EmailTemplateKey.PASSWORD_CHANGE_BLOCKED]: {
    1: PasswordChangeBlockedV1Params;
  };
}

export type EmailTemplateVersionFor<TKey extends EmailTemplateKey> = Extract<
  keyof EmailTemplateParamsMap[TKey],
  number
>;

export type EmailTemplateParamsFor<
  TKey extends EmailTemplateKey,
  TVersion extends EmailTemplateVersionFor<TKey>,
> = EmailTemplateParamsMap[TKey][TVersion];

export interface EmailTemplateReference<
  TKey extends EmailTemplateKey = EmailTemplateKey,
  TVersion extends number = number,
> {
  key: TKey;
  version: TVersion;
}

type SensitiveEmailTemplateParamNames = {
  [TKey in EmailTemplateKey]: {
    [TVersion in EmailTemplateVersionFor<TKey>]: ReadonlyArray<
      Extract<keyof EmailTemplateParamsMap[TKey][TVersion], string>
    >;
  };
};

/**
 * Parameters that carry credentials (e.g. one-time tokens) and therefore must be
 * encrypted at rest and discarded once the message reaches a terminal state.
 */
export const SensitiveEmailTemplateParams = {
  [EmailTemplateKey.WELCOME]: { 1: [] },
  [EmailTemplateKey.EMAIL_VERIFICATION]: { 1: ['verification_url'] },
  [EmailTemplateKey.PASSWORD_CHANGED]: { 1: [] },
  [EmailTemplateKey.PASSWORD_CHANGE_BLOCKED]: { 1: [] },
} as const satisfies SensitiveEmailTemplateParamNames;

export const getSensitiveEmailTemplateParamNames = (
  templateKey: string,
  templateVersion: number,
): ReadonlyArray<string> => {
  const versions = (
    SensitiveEmailTemplateParams as Readonly<Record<string, Readonly<Record<number, ReadonlyArray<string>>>>>
  )[templateKey];

  return versions?.[templateVersion] ?? [];
};

export const buildEmailTemplateParamAad = (templateKey: string, templateVersion: number, paramName: string): string =>
  [templateKey, templateVersion, paramName].join(':');

export const ActiveEmailTemplateVersion = {
  [EmailTemplateKey.WELCOME]: EmailTemplateVersion.V1,
  [EmailTemplateKey.EMAIL_VERIFICATION]: EmailTemplateVersion.V1,
  [EmailTemplateKey.PASSWORD_CHANGED]: EmailTemplateVersion.V1,
  [EmailTemplateKey.PASSWORD_CHANGE_BLOCKED]: EmailTemplateVersion.V1,
} as const satisfies {
  [TKey in EmailTemplateKey]: EmailTemplateVersionFor<TKey>;
};
