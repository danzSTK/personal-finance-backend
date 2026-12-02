import {
  FISCAL_NOTE_DEFAULT_RETRY_AFTER_SECONDS,
  FiscalNoteErrorCodes,
  type FiscalNoteFailureOrigin,
} from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import { RetryAfterApplicationError } from '@/shared/application';

export class SefazTemporarilyUnavailableError extends RetryAfterApplicationError {
  readonly code = FiscalNoteErrorCodes.SEFAZ_TEMPORARILY_UNAVAILABLE;
  readonly httpStatus?: number;
  readonly failureOrigin?: FiscalNoteFailureOrigin;

  constructor(
    retryAfterSeconds = FISCAL_NOTE_DEFAULT_RETRY_AFTER_SECONDS,
    message = 'SEFAZ service is temporarily unavailable. Please try again later.',
    httpStatus?: number,
    failureOrigin?: FiscalNoteFailureOrigin,
  ) {
    super(message, retryAfterSeconds);
    this.httpStatus = httpStatus;
    this.failureOrigin = failureOrigin;
  }
}
