import {
  FiscalNoteErrorCodes,
  type FiscalNoteFailureOrigin,
} from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import { ApplicationError } from '@/shared/application';

export class SefazTimeoutError extends ApplicationError {
  readonly code = FiscalNoteErrorCodes.SEFAZ_TIMEOUT;
  readonly failureOrigin?: FiscalNoteFailureOrigin;

  constructor(message = 'SEFAZ request timed out.', failureOrigin?: FiscalNoteFailureOrigin) {
    super(message);
    this.failureOrigin = failureOrigin;
  }
}
