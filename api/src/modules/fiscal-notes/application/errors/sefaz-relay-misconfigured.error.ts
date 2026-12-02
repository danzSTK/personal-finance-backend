import {
  FiscalNoteErrorCodes,
  type FiscalNoteFailureOrigin,
  FiscalNoteFailureOrigins,
} from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import { ApplicationError } from '@/shared/application';
import { HttpStatus } from '@nestjs/common';

export class SefazRelayMisconfiguredError extends ApplicationError {
  readonly code = FiscalNoteErrorCodes.SEFAZ_TEMPORARILY_UNAVAILABLE;
  readonly httpStatus = HttpStatus.SERVICE_UNAVAILABLE;
  readonly relayStatus: number;
  readonly failureOrigin: FiscalNoteFailureOrigin = FiscalNoteFailureOrigins.RELAY;

  constructor(relayStatus: number, message = 'SEFAZ service is temporarily unavailable. Please try again later.') {
    super(message);
    this.relayStatus = relayStatus;
  }
}
