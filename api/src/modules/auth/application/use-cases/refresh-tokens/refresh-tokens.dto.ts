import { SessionMetadata } from '@/common/models/interfaces';

export interface RefreshTokensUseCaseInput {
  userId: string;
  oldJti: string;
  /** Family (`fid`) of the presented token; `null` for tokens issued before families existed. */
  oldFamilyId: string | null;
  sessionMetadata: SessionMetadata;
}
