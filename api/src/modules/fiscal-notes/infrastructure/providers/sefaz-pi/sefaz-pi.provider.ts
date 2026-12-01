import {
  IFiscalNoteProvider,
  ParsedFiscalNoteData,
} from '@/modules/fiscal-notes/application/ports/fiscal-note-provider.port';
import { FiscalNoteSupportedUfs } from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import { FiscalNoteInput } from '@/modules/fiscal-notes/domain/value-objects/fiscal-note-input.vo';
import { SefazPiHttpClient } from '@/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.http-client';
import { SefazPiParser } from '@/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.parser';
import { Injectable } from '@nestjs/common';

@Injectable()
export class SefazPiProvider extends IFiscalNoteProvider {
  readonly uf = FiscalNoteSupportedUfs.PI;

  constructor(
    private readonly httpClient: SefazPiHttpClient,
    private readonly parser: SefazPiParser,
  ) {
    super();
  }

  async fetchAndParse(input: FiscalNoteInput): Promise<ParsedFiscalNoteData> {
    const response = await this.httpClient.queryFiscalNote(input);
    return this.parser.parse(response, input.accessKey);
  }
}
