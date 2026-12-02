/* eslint-disable @typescript-eslint/unbound-method */
import { FiscalNoteSefazNotFoundError } from '@/modules/fiscal-notes/application/errors';
import { ParsedFiscalNoteData } from '@/modules/fiscal-notes/application/ports';
import { FiscalNoteSupportedUfs } from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import { FiscalNoteInput } from '@/modules/fiscal-notes/domain/value-objects/fiscal-note-input.vo';
import {
  type SefazPiApiResponse,
  SefazPiHttpClient,
} from '@/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.http-client';
import { SefazPiParser } from '@/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.parser';
import { SefazPiProvider } from '@/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.provider';

const VALID_PI_KEY = '22261112345678000195650170000488461261148860';

describe('SefazPiProvider', () => {
  let httpClient: jest.Mocked<SefazPiHttpClient>;
  let parser: jest.Mocked<SefazPiParser>;
  let provider: SefazPiProvider;

  beforeEach(() => {
    jest.clearAllMocks();
    httpClient = {
      queryFiscalNote: jest.fn(),
    } as unknown as jest.Mocked<SefazPiHttpClient>;
    parser = {
      parse: jest.fn(),
    } as unknown as jest.Mocked<SefazPiParser>;
    provider = new SefazPiProvider(httpClient, parser);
  });

  describe('fetchAndParse', () => {
    it('exposes PI UF code', () => {
      expect(provider.uf).toBe(FiscalNoteSupportedUfs.PI);
    });

    it('delegates response to parser.parse', async () => {
      const input = FiscalNoteInput.parse(VALID_PI_KEY);
      const apiResponse = { chaveNfe: VALID_PI_KEY } as SefazPiApiResponse;
      const parsed = { accessKey: VALID_PI_KEY } as ParsedFiscalNoteData;
      httpClient.queryFiscalNote.mockResolvedValue(apiResponse);
      parser.parse.mockReturnValue(parsed);

      const result = await provider.fetchAndParse(input);

      expect(result).toBe(parsed);
      expect(httpClient.queryFiscalNote).toHaveBeenCalledWith(input);
      expect(parser.parse).toHaveBeenCalledWith(apiResponse, VALID_PI_KEY);
    });

    it('propagates FiscalNoteSefazNotFoundError from httpClient', async () => {
      const input = FiscalNoteInput.parse(VALID_PI_KEY);
      httpClient.queryFiscalNote.mockRejectedValue(new FiscalNoteSefazNotFoundError());

      await expect(provider.fetchAndParse(input)).rejects.toThrow(FiscalNoteSefazNotFoundError);
      expect(parser.parse).not.toHaveBeenCalled();
    });
  });
});
