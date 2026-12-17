export interface OAuthCallbackEmail {
  value: string;
  /** true somente quando o Google informou `verified === true`. */
  verified: boolean;
}

export interface OAuthCallbackUseCaseDto {
  googleId: string;
  name: string;
  emails: ReadonlyArray<OAuthCallbackEmail>;
}
