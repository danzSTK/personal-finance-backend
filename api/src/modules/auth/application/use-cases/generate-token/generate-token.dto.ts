import { UserStatus } from '@/common/models/enums';
import { SessionMetadata } from '@/common/models/interfaces';
import { type SessionConsumptionResult } from '@/modules/auth/domain/constants/session-consumption.constants';

export interface GenerateTokenUseCaseInput {
  userId: string;
  email: string;
  status: UserStatus;
  credentialVersion: number;
  sessionMetadata: SessionMetadata;
}

export interface GenerateTokenOutput {
  accessToken: string;
  refreshToken: string;
}

export interface RotateTokenUseCaseInput extends GenerateTokenUseCaseInput {
  previousJti: string;
  /** Family (`fid`) of the presented refresh token; `null` for tokens issued before families existed. */
  previousFamilyId: string | null;
}

export type RotateTokenOutput =
  | { result: typeof SessionConsumptionResult.CONSUMED; tokens: GenerateTokenOutput }
  | { result: typeof SessionConsumptionResult.REPLAYED }
  | { result: typeof SessionConsumptionResult.NOT_FOUND };
