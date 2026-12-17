export interface RefreshStrategyResponse {
  id: string;
  oldRefreshTokenJti: string;
  /** Family (`fid`) of the presented token; `null` for tokens issued before families existed. */
  familyId: string | null;
}
