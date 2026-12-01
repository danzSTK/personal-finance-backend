import {
  FiscalNoteCancelledOrDeniedError,
  FiscalNoteParseFailedError,
} from '@/modules/fiscal-notes/application/errors';
import {
  FiscalNoteSupportedUfs,
  SEFAZ_PI_PARSER_VERSION,
} from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import { FiscalNoteHomologationNotAllowedError } from '@/modules/fiscal-notes/domain/errors';
import { type SefazPiApiResponse } from '@/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.http-client';
import { SefazPiParser } from '@/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.parser';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const VALID_PI_KEY = '22261112345678000195650170000488461261148860';

function readJsonFixture(name: string): SefazPiApiResponse {
  const raw = readFileSync(join(__dirname, '__fixtures__', name), 'utf8');
  return JSON.parse(raw) as SefazPiApiResponse;
}

describe('SefazPiParser', () => {
  let parser: SefazPiParser;

  beforeEach(() => {
    jest.clearAllMocks();
    parser = new SefazPiParser();
  });

  describe('parse', () => {
    it('parses complete SEFAZ-PI fixture with 10-decimal unit price, empty tax, prefixed payment methods, civil date, and Zero-PII', () => {
      const payload = readJsonFixture('sefaz-pi-complete.json');
      const parsed = parser.parse(payload, VALID_PI_KEY);

      expect(parsed).toEqual({
        accessKey: VALID_PI_KEY,
        sourceUf: FiscalNoteSupportedUfs.PI,
        number: '48846',
        series: '17',
        issuedAt: new Date('2026-11-27T02:22:42.000Z'),
        issuedDate: '2026-11-26',
        protocol: '222260012345678',
        issuerName: 'SUPERMERCADO PIAUI EXEMPLO LTDA',
        issuerCnpj: '12345678000195',
        issuerAddress: 'AV FREI SERAFIM, 1000, CENTRO, TERESINA, PI, 64000-020',
        grossAmountCents: 5029,
        discountAmountCents: 357,
        payableAmountCents: 4672,
        taxAmountCents: 0,
        changeAmountCents: null,
        xmlVersion: '4.00',
        xsltVersion: null,
        parserVersion: SEFAZ_PI_PARSER_VERSION,
        items: [
          {
            position: 1,
            rawDescription: 'BANANA PRATA KG',
            storeCode: '7890001',
            unit: 'KG',
            quantity: 1.25,
            unitPrice: 11.59,
            totalPriceCents: 1449,
          },
          {
            position: 2,
            rawDescription: 'CAFE TORRADO 500G',
            storeCode: null,
            unit: 'UN',
            quantity: 2,
            unitPrice: 17.9,
            totalPriceCents: 3580,
          },
        ],
        payments: [
          {
            position: 1,
            methodLabel: 'Cartão de Débito',
            amountCents: 2672,
          },
          {
            position: 2,
            methodLabel: 'Pagamento Instantâneo (PIX)',
            amountCents: 2000,
          },
        ],
      });

      const serialized = JSON.stringify(parsed);
      expect(serialized).not.toContain('999.888.777-66');
      expect(serialized).not.toContain('99988877766');
      expect(serialized).not.toContain('CONSUMIDOR PIAUI PRIVADO');
      expect(serialized).not.toContain('ATENDENTE MARIA SILVANA');
      expect(serialized).not.toContain('RUA SECRETA');
    });

    it('uses Nome Fantasia fallback, derives unitPrice fallback when omitted, applies -03:00 when offset omitted, and parses positive Troco', () => {
      const payload = readJsonFixture('sefaz-pi-complete.json');
      payload.abaNfeHtml = payload.abaNfeHtml.replace('26/11/2026 23:22:42-03:00', '26/11/2026 14:10:00');
      payload.abaEmitenteHtml =
        '<label class="label-emitente">Nome Fantasia</label><span class="value-emitente">MERCADINHO PIAUI</span>' +
        '<label class="label-emitente">CNPJ</label><span class="value-emitente">12.345.678/0001-95</span>';
      payload.abaProdutosServicosHtml =
        '<table class="toggle box"><tr><td>1</td><td>AGUA MINERAL</td><td>3,0000</td><td></td><td>9,00</td></tr></table>' +
        '<div id="toggle1" class="toggable"><label>Código do Produto</label><span>10</span></div>';
      payload.abaTotaisHtml =
        '<label class="label-total">Valor Total dos Produtos</label><span class="value-total">9,00</span>' +
        '<label class="label-total">Valor Total da NFe</label><span class="value-total">9,00</span>';
      payload.abaCobrancaHtml =
        '<table class="toggle box"><tr><td>0</td><td>1 - Dinheiro</td><td>10,00</td></tr></table>' +
        '<div class="toggable"><label>Troco</label><span>1,00</span></div>';

      const parsed = parser.parse(payload, VALID_PI_KEY);

      expect(parsed.issuerName).toBe('MERCADINHO PIAUI');
      expect(parsed.issuerAddress).toBeNull();
      expect(parsed.issuedDate).toBe('2026-11-26');
      expect(parsed.issuedAt.toISOString()).toBe('2026-11-26T17:10:00.000Z');
      expect(parsed.items[0]).toEqual({
        position: 1,
        rawDescription: 'AGUA MINERAL',
        storeCode: '10',
        unit: 'UN',
        quantity: 3,
        unitPrice: 3,
        totalPriceCents: 900,
      });
      expect(parsed.changeAmountCents).toBe(100);
    });

    it('parses real SEFAZ-PI DOM (.box-items/.box-item products, .box-items-cobr/.box-item-cobr payments) from fixture', () => {
      const payload = readJsonFixture('sefaz-pi-complete.json');
      expect(payload.abaProdutosServicosHtml).toContain('class="box-items"');
      expect(payload.abaProdutosServicosHtml).not.toContain('<table');
      expect(payload.abaProdutosServicosHtml).not.toContain('fixo-prod-serv');
      expect(payload.abaCobrancaHtml).toContain('class="box-items-cobr"');
      expect(payload.abaCobrancaHtml).not.toContain('<table');

      const parsed = parser.parse(payload, VALID_PI_KEY);

      expect(parsed.items.map(item => item.rawDescription)).toEqual(['BANANA PRATA KG', 'CAFE TORRADO 500G']);
      expect(parsed.payments.map(payment => payment.methodLabel)).toEqual([
        'Cartão de Débito',
        'Pagamento Instantâneo (PIX)',
      ]);
    });

    it('falls back to positional .box-item:not(.botao) span.value when label-mobile labels are absent', () => {
      const payload = readJsonFixture('sefaz-pi-complete.json');
      payload.abaProdutosServicosHtml =
        '<div class="toggle box"><div class="box-items">' +
        '<div class="box-item botao"><span class="value">+</span></div>' +
        '<div class="box-item"><span class="value">1</span></div>' +
        '<div class="box-item"><span class="value">AGUA MINERAL</span></div>' +
        '<div class="box-item"><span class="value">3,0000</span></div>' +
        '<div class="box-item"><span class="value">UN</span></div>' +
        '<div class="box-item"><span class="value">9,00</span></div>' +
        '</div></div>' +
        '<div id="toggle1" class="toggable"><label>Código do Produto</label><span>10</span></div>';
      payload.abaTotaisHtml =
        '<label class="label-total">Valor Total dos Produtos</label><span class="value-total">9,00</span>' +
        '<label class="label-total">Valor Total da NFe</label><span class="value-total">9,00</span>';
      payload.abaCobrancaHtml =
        '<div class="toggle box"><div class="box-items-cobr">' +
        '<div class="box-item-cobr"><span class="value">0 - Pagamento à vista</span></div>' +
        '<div class="box-item-cobr"><span class="value">1 - Dinheiro</span></div>' +
        '<div class="box-item-cobr"><span class="value">9,00</span></div>' +
        '</div></div>';

      const parsed = parser.parse(payload, VALID_PI_KEY);

      expect(parsed.items[0]).toEqual({
        position: 1,
        rawDescription: 'AGUA MINERAL',
        storeCode: '10',
        unit: 'UN',
        quantity: 3,
        unitPrice: 3,
        totalPriceCents: 900,
      });
      expect(parsed.payments).toEqual([{ position: 1, methodLabel: 'Dinheiro', amountCents: 900 }]);
    });

    it('reads Troco from sibling .box-items-cobr rows (label row followed by span.value row)', () => {
      const payload = readJsonFixture('sefaz-pi-complete.json');
      payload.abaCobrancaHtml = payload.abaCobrancaHtml.replace(
        '<div class="box-items-cobr"><div class="box-item-cobr"><span class="value"></span></div></div>',
        '<div class="box-items-cobr"><div class="box-item-cobr"><span class="value">1,00</span></div></div>',
      );
      expect(payload.abaCobrancaHtml).toContain(
        '<label class="label">Troco</label></div></div><div class="box-items-cobr">',
      );
      expect(payload.abaCobrancaHtml).toContain('<span class="value">1,00</span>');

      const parsed = parser.parse(payload, VALID_PI_KEY);
      expect(parsed.changeAmountCents).toBe(100);

      const zeroChange = readJsonFixture('sefaz-pi-complete.json');
      zeroChange.abaCobrancaHtml = zeroChange.abaCobrancaHtml.replace(
        '<div class="box-items-cobr"><div class="box-item-cobr"><span class="value"></span></div></div>',
        '<div class="box-items-cobr"><div class="box-item-cobr"><span class="value">0,00</span></div></div>',
      );
      expect(parser.parse(zeroChange, VALID_PI_KEY).changeAmountCents).toBeNull();

      const emptyChange = readJsonFixture('sefaz-pi-complete.json');
      expect(parser.parse(emptyChange, VALID_PI_KEY).changeAmountCents).toBeNull();
    });

    it('throws when sibling-row Troco value is not a valid monetary amount', () => {
      const payload = readJsonFixture('sefaz-pi-complete.json');
      payload.abaCobrancaHtml = payload.abaCobrancaHtml.replace(
        '<div class="box-items-cobr"><div class="box-item-cobr"><span class="value"></span></div></div>',
        '<div class="box-items-cobr"><div class="box-item-cobr"><span class="value">abc</span></div></div>',
      );

      expect(() => parser.parse(payload, VALID_PI_KEY)).toThrow(FiscalNoteParseFailedError);
    });

    it('uses legend#lg_situacao to reject homologation and cancelled/denied situations while accepting AUTORIZADA/produção', () => {
      const authorized = readJsonFixture('sefaz-pi-complete.json');
      expect(authorized.abaNfeHtml).toContain('<legend id="lg_situacao"');
      expect(() => parser.parse(authorized, VALID_PI_KEY)).not.toThrow();

      const homologation = readJsonFixture('sefaz-pi-complete.json');
      homologation.abaNfeHtml = homologation.abaNfeHtml.replace(
        'Situação Atual: AUTORIZADA (Ambiente de autorização: produção)',
        'Situação Atual: AUTORIZADA (Ambiente de autorização: homologação)',
      );
      expect(() => parser.parse(homologation, VALID_PI_KEY)).toThrow(FiscalNoteHomologationNotAllowedError);

      const cancelledLegend = readJsonFixture('sefaz-pi-complete.json');
      cancelledLegend.abaNfeHtml = cancelledLegend.abaNfeHtml.replace(
        'Situação Atual: AUTORIZADA (Ambiente de autorização: produção)',
        'Situação Atual: CANCELADA (Ambiente de autorização: produção)',
      );
      expect(() => parser.parse(cancelledLegend, VALID_PI_KEY)).toThrow(FiscalNoteCancelledOrDeniedError);

      const deniedLegend = readJsonFixture('sefaz-pi-complete.json');
      deniedLegend.abaNfeHtml = deniedLegend.abaNfeHtml.replace(
        'Situação Atual: AUTORIZADA (Ambiente de autorização: produção)',
        'Situação Atual: DENEGADA (Ambiente de autorização: produção)',
      );
      expect(() => parser.parse(deniedLegend, VALID_PI_KEY)).toThrow(FiscalNoteCancelledOrDeniedError);
    });

    it('accounts for freight/other expenses in grossAmountCents arithmetic integrity check', () => {
      const payload = readJsonFixture('sefaz-pi-complete.json');
      payload.abaTotaisHtml =
        '<label class="label-total">Valor Total dos Produtos</label><span class="value-total">50,29</span>' +
        '<label class="label-total">Valor Total dos Descontos</label><span class="value-total">3,57</span>' +
        '<label class="label-total">Valor do Frete</label><span class="value-total">5,00</span>' +
        '<label class="label-total">Outras Despesas Acessórias</label><span class="value-total">1,00</span>' +
        '<label class="label-total">Valor Total da NFe</label><span class="value-total">52,72</span>';

      const parsed = parser.parse(payload, VALID_PI_KEY);
      expect(parsed.grossAmountCents).toBe(5629);
      expect(parsed.discountAmountCents).toBe(357);
      expect(parsed.payableAmountCents).toBe(5272);
    });

    it('throws FiscalNoteCancelledOrDeniedError when cancelado is true or eventos indicate cancellation/denial', () => {
      const cancelled = readJsonFixture('sefaz-pi-cancelled.json');
      expect(() => parser.parse(cancelled, VALID_PI_KEY)).toThrow(FiscalNoteCancelledOrDeniedError);

      const eventCancelled = readJsonFixture('sefaz-pi-complete.json');
      eventCancelled.eventos = [{ tpEvento: '110111', xEvento: 'Cancelamento homologado' }];
      expect(() => parser.parse(eventCancelled, VALID_PI_KEY)).toThrow(FiscalNoteCancelledOrDeniedError);

      const denied = readJsonFixture('sefaz-pi-complete.json');
      denied.eventos = [{ cStat: '302', descricao: 'Uso Denegado' }];
      expect(() => parser.parse(denied, VALID_PI_KEY)).toThrow(FiscalNoteCancelledOrDeniedError);
    });

    it('throws FiscalNoteHomologationNotAllowedError when abaNfeHtml indicates homologation environment', () => {
      const payload = readJsonFixture('sefaz-pi-complete.json');
      payload.abaNfeHtml = `<label class="label-nfe">Tipo de Ambiente</label><span class="value-nfe">2 - Homologação</span>${payload.abaNfeHtml}`;

      expect(() => parser.parse(payload, VALID_PI_KEY)).toThrow(FiscalNoteHomologationNotAllowedError);
    });

    it('throws FiscalNoteParseFailedError on divergent accessKey, empty items, or inconsistent totals', () => {
      const payload = readJsonFixture('sefaz-pi-complete.json');
      expect(() => parser.parse(payload, '22261112345678000195650170000488471261148875')).toThrow(
        FiscalNoteParseFailedError,
      );

      const noItems = readJsonFixture('sefaz-pi-complete.json');
      noItems.abaProdutosServicosHtml = '<div>Sem itens</div>';
      expect(() => parser.parse(noItems, VALID_PI_KEY)).toThrow(FiscalNoteParseFailedError);

      const badTotals = readJsonFixture('sefaz-pi-complete.json');
      badTotals.abaTotaisHtml = badTotals.abaTotaisHtml.replace('50,29', '99,99');
      expect(() => parser.parse(badTotals, VALID_PI_KEY)).toThrow(FiscalNoteParseFailedError);
    });
  });
});
