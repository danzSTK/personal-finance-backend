import { DateOnlyString, isValidDateOnly, toDateOnly } from '@/common/utils/date-only';
import {
  FiscalNoteCancelledOrDeniedError,
  FiscalNoteParseFailedError,
} from '@/modules/fiscal-notes/application/errors';
import {
  ParsedFiscalNoteData,
  ParsedFiscalNoteItemData,
  ParsedFiscalNotePaymentData,
} from '@/modules/fiscal-notes/application/ports/fiscal-note-provider.port';
import {
  FISCAL_NOTE_CNPJ_REGEX,
  FISCAL_NOTE_DECIMAL_MAX_FRACTION_DIGITS,
  FISCAL_NOTE_DECIMAL_MAX_INTEGER_DIGITS,
  FISCAL_NOTE_DEFAULT_UNIT,
  FISCAL_NOTE_ISSUER_NAME_MAX_LENGTH,
  FISCAL_NOTE_ITEM_DESCRIPTION_MAX_LENGTH,
  FISCAL_NOTE_ITEM_STORE_CODE_MAX_LENGTH,
  FISCAL_NOTE_ITEM_UNIT_MAX_LENGTH,
  FISCAL_NOTE_NUMBER_MAX_LENGTH,
  FISCAL_NOTE_PAYMENT_METHOD_MAX_LENGTH,
  FISCAL_NOTE_PROTOCOL_MAX_LENGTH,
  FISCAL_NOTE_SERIES_MAX_LENGTH,
  FISCAL_NOTE_TOTAL_TOLERANCE_CENTS,
  FISCAL_NOTE_XML_VERSION_MAX_LENGTH,
  FiscalNoteSupportedUfs,
  SEFAZ_PI_DECIMAL_MAX_FRACTION_DIGITS,
  SEFAZ_PI_PARSER_VERSION,
  SEFAZ_PI_TIMEZONE_OFFSET,
} from '@/modules/fiscal-notes/domain/constants/fiscal-notes.constants';
import { FiscalNoteHomologationNotAllowedError } from '@/modules/fiscal-notes/domain/errors';
import {
  SefazPiApiResponse,
  SefazPiEvento,
} from '@/modules/fiscal-notes/infrastructure/providers/sefaz-pi/sefaz-pi.http-client';
import { Injectable } from '@nestjs/common';
import * as cheerio from 'cheerio/slim';

const NON_DIGIT_REGEX = /\D/g;
const WHITESPACE_REGEX = /\s+/g;
const DIACRITICS_REGEX = /[\u0300-\u036f]/g;
const NUMERIC_CODE_PREFIX_REGEX = /^\d+\s*-\s*/;
const TRAILING_COLON_REGEX = /:$/;
const ISSUED_AT_REGEX = /(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})(?:\s*([+-]\d{2}:\d{2}))?/;
const PT_BR_DECIMAL_REGEX = new RegExp(
  `^\\d+(?:\\.\\d{3})*(?:,\\d{1,${SEFAZ_PI_DECIMAL_MAX_FRACTION_DIGITS}})?$|^\\d+(?:,\\d{1,${SEFAZ_PI_DECIMAL_MAX_FRACTION_DIGITS}})?$`,
);
const PT_BR_MONEY_REGEX = /^(\d+(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$/;

const CANCELLED_EVENT_TYPES = new Set(['110111', '110112']);
const CANCELLED_CSTAT_CODES = new Set(['101', '135', '151', '155']);
const DENIED_CSTAT_CODES = new Set(['110', '301', '302', '303']);
const SCALE_4_FACTOR = 10 ** FISCAL_NOTE_DECIMAL_MAX_FRACTION_DIGITS;

@Injectable()
export class SefazPiParser {
  parse(payload: SefazPiApiResponse, requestedAccessKey: string): ParsedFiscalNoteData {
    this.assertNotCancelledOrDenied(payload);

    const extractedAccessKey = payload.chaveNfe.replace(NON_DIGIT_REGEX, '');
    if (extractedAccessKey !== requestedAccessKey) {
      throw new FiscalNoteParseFailedError('Extracted fiscal note access key does not match requested access key.');
    }

    const nfeInfo = this.extractNfeInfo(payload);
    const issuer = this.extractIssuer(payload.abaEmitenteHtml);
    const items = this.extractItems(payload.abaProdutosServicosHtml);
    const totals = this.extractTotals(payload.abaTotaisHtml, nfeInfo.payableFallbackCents);
    const { payments, changeAmountCents } = this.extractPayments(payload.abaCobrancaHtml);

    this.validateIntegrity({
      issuerName: issuer.issuerName,
      issuerCnpj: issuer.issuerCnpj,
      items,
      payments,
      grossAmountCents: totals.grossAmountCents,
      discountAmountCents: totals.discountAmountCents,
      payableAmountCents: totals.payableAmountCents,
      taxAmountCents: totals.taxAmountCents,
      changeAmountCents,
      number: nfeInfo.number,
      series: nfeInfo.series,
      issuedAt: nfeInfo.issuedAt,
      issuedDate: nfeInfo.issuedDate,
    });

    return {
      accessKey: extractedAccessKey,
      sourceUf: FiscalNoteSupportedUfs.PI,
      number: nfeInfo.number,
      series: nfeInfo.series,
      issuedAt: nfeInfo.issuedAt,
      issuedDate: nfeInfo.issuedDate,
      protocol: nfeInfo.protocol,
      issuerName: issuer.issuerName,
      issuerCnpj: issuer.issuerCnpj,
      issuerAddress: issuer.issuerAddress,
      grossAmountCents: totals.grossAmountCents,
      discountAmountCents: totals.discountAmountCents,
      payableAmountCents: totals.payableAmountCents,
      taxAmountCents: totals.taxAmountCents,
      changeAmountCents,
      xmlVersion: nfeInfo.xmlVersion,
      xsltVersion: null,
      parserVersion: SEFAZ_PI_PARSER_VERSION,
      items,
      payments,
    };
  }

  private assertNotCancelledOrDenied(payload: SefazPiApiResponse): void {
    if (payload.cancelado === true) {
      throw new FiscalNoteCancelledOrDeniedError();
    }

    if (!Array.isArray(payload.eventos)) {
      return;
    }

    for (const evento of payload.eventos) {
      if (this.isCancellationOrDenialEvent(evento)) {
        throw new FiscalNoteCancelledOrDeniedError();
      }
    }
  }

  private isCancellationOrDenialEvent(evento: SefazPiEvento | null | undefined): boolean {
    if (!evento || typeof evento !== 'object') {
      return false;
    }

    const tpEvento = evento.tpEvento !== undefined && evento.tpEvento !== null ? String(evento.tpEvento).trim() : '';
    const cStat = evento.cStat !== undefined && evento.cStat !== null ? String(evento.cStat).trim() : '';

    if (CANCELLED_EVENT_TYPES.has(tpEvento) || CANCELLED_CSTAT_CODES.has(cStat) || DENIED_CSTAT_CODES.has(cStat)) {
      return true;
    }

    const textCandidates = [evento.xEvento, evento.descricao, evento.motivo, evento.xMotivo, evento.status]
      .filter((value): value is string => typeof value === 'string')
      .map(value => this.normalizeForMatch(value));

    return textCandidates.some(text => text.includes('cancelad') || text.includes('denegad'));
  }

  private extractNfeInfo(payload: SefazPiApiResponse): {
    number: string;
    series: string;
    issuedAt: Date;
    issuedDate: DateOnlyString;
    protocol: string | null;
    xmlVersion: string | null;
    payableFallbackCents: number | null;
  } {
    const $ = cheerio.load(payload.abaNfeHtml);
    const fields = this.extractLabelValueMap($, 'label.label-nfe', 'span.value-nfe');

    const environmentRaw = this.findField(fields, ['tipo de ambiente', 'ambiente']);
    if (environmentRaw) {
      const normalizedEnv = this.normalizeForMatch(environmentRaw);
      if (normalizedEnv.startsWith('2') || normalizedEnv.includes('homologac')) {
        throw new FiscalNoteHomologationNotAllowedError();
      }
    }

    // DOM real: situação e ambiente vêm em <legend id="lg_situacao">, ex.:
    // "Situação Atual: AUTORIZADA (Ambiente de autorização: produção)".
    const situationText = this.normalizeForMatch($('legend#lg_situacao').text());
    if (situationText) {
      if (situationText.includes('homologac')) {
        throw new FiscalNoteHomologationNotAllowedError();
      }

      if (situationText.includes('cancelad') || situationText.includes('denegad')) {
        throw new FiscalNoteCancelledOrDeniedError();
      }
    }

    const rootNumber =
      payload.numero !== undefined && payload.numero !== null ? this.normalizeWhitespace(String(payload.numero)) : '';
    const number = this.truncate(
      rootNumber || (this.findField(fields, ['numero']) ?? ''),
      FISCAL_NOTE_NUMBER_MAX_LENGTH,
    );
    const series = this.truncate(this.findField(fields, ['serie']) ?? '', FISCAL_NOTE_SERIES_MAX_LENGTH);
    const rawIssuedAt = this.findField(fields, ['data de emissao']);

    if (!number || !series || !rawIssuedAt) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI abaNfeHtml is missing required identification fields.');
    }

    const { issuedAt, issuedDate } = this.parseIssuedAt(rawIssuedAt);

    const inputProtocol = this.normalizeWhitespace(
      String($('input#nProt').attr('value') ?? $('input#nProt').val() ?? ''),
    );
    const labelProtocol = this.findField(fields, ['protocolo', 'protocolo de autorizacao']) ?? '';
    const protocolCandidate = inputProtocol || labelProtocol;
    const protocolDigits = protocolCandidate.replace(NON_DIGIT_REGEX, '');
    const resolvedProtocol = protocolDigits || protocolCandidate;
    const protocol = resolvedProtocol ? this.truncate(resolvedProtocol, FISCAL_NOTE_PROTOCOL_MAX_LENGTH) : null;

    const rawXmlVersion =
      typeof payload.versao === 'string' && payload.versao.trim().length > 0
        ? this.normalizeWhitespace(payload.versao)
        : (this.findField(fields, ['versao xml', 'versao']) ?? '');
    const xmlVersion = rawXmlVersion ? this.truncate(rawXmlVersion, FISCAL_NOTE_XML_VERSION_MAX_LENGTH) : null;

    const rawPayableFallback = this.findField(fields, ['valor total da nota fiscal']);
    const payableFallbackCents = rawPayableFallback ? this.parsePtBrCents(rawPayableFallback) : null;

    return {
      number,
      series,
      issuedAt,
      issuedDate,
      protocol,
      xmlVersion,
      payableFallbackCents,
    };
  }

  private extractIssuer(abaEmitenteHtml: string): {
    issuerName: string;
    issuerCnpj: string;
    issuerAddress: string | null;
  } {
    const $ = cheerio.load(abaEmitenteHtml);
    const fields = this.extractLabelValueMap($, 'label.label-emitente', 'span.value-emitente');

    const rawName = this.findField(fields, ['nome / razao social', 'razao social', 'nome fantasia']) ?? '';
    const issuerName = this.truncate(rawName, FISCAL_NOTE_ISSUER_NAME_MAX_LENGTH);
    const issuerCnpj = (this.findField(fields, ['cnpj']) ?? '').replace(NON_DIGIT_REGEX, '');

    const street = this.findField(fields, ['endereco']) ?? '';
    const neighborhood = this.findField(fields, ['bairro / distrito', 'bairro']) ?? '';
    const rawCity = this.findField(fields, ['municipio']) ?? '';
    const city = rawCity.replace(NUMERIC_CODE_PREFIX_REGEX, '').trim();
    const uf = (this.findField(fields, ['uf']) ?? '').toUpperCase();
    const cep = this.findField(fields, ['cep']) ?? '';

    const addressParts = [street, neighborhood, city, uf, cep].filter(part => part.length > 0);
    const issuerAddress = addressParts.length > 0 ? addressParts.join(', ') : null;

    return {
      issuerName,
      issuerCnpj,
      issuerAddress,
    };
  }

  private extractItems(abaProdutosServicosHtml: string): ParsedFiscalNoteItemData[] {
    const $ = cheerio.load(abaProdutosServicosHtml);
    const boxes = $('.toggle.box');
    if (boxes.length === 0) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI abaProdutosServicosHtml contains no item blocks.');
    }

    const items: ParsedFiscalNoteItemData[] = [];

    boxes.each((index, boxElement) => {
      const $box = $(boxElement);
      const cells = this.extractProductBoxCells($, $box);

      const numRaw = cells.num;
      const rawDescription = this.truncate(cells.description, FISCAL_NOTE_ITEM_DESCRIPTION_MAX_LENGTH);
      const quantity = this.parsePtBrDecimal(cells.quantity);
      const rawUnit = cells.unit.toUpperCase();
      const unit = rawUnit ? this.truncate(rawUnit, FISCAL_NOTE_ITEM_UNIT_MAX_LENGTH) : FISCAL_NOTE_DEFAULT_UNIT;
      const totalPriceCents = this.parsePtBrCents(cells.total);

      if (!rawDescription || quantity === null || quantity <= 0 || totalPriceCents === null) {
        throw new FiscalNoteParseFailedError(`Malformed SEFAZ-PI item block at position ${index + 1}.`);
      }

      const itemNum = numRaw.replace(NON_DIGIT_REGEX, '') || String(index + 1);
      const $detail = this.findItemDetailContainer($, $box, itemNum, index + 1);
      const detailFields = $detail ? this.extractLabelValueMap($, 'label', 'span', $detail) : new Map<string, string>();

      const rawStoreCode = this.findField(detailFields, ['codigo do produto']) ?? '';
      const storeCode = rawStoreCode ? this.truncate(rawStoreCode, FISCAL_NOTE_ITEM_STORE_CODE_MAX_LENGTH) : null;

      const rawUnitPrice = this.findField(detailFields, ['valor unitario de comercializacao', 'valor unitario']);
      let unitPrice: number;
      if (rawUnitPrice) {
        const parsedUnitPrice = this.parsePtBrDecimal(rawUnitPrice);
        if (parsedUnitPrice === null) {
          throw new FiscalNoteParseFailedError(`Invalid unit price for SEFAZ-PI item at position ${index + 1}.`);
        }
        unitPrice = parsedUnitPrice;
      } else {
        unitPrice = this.roundToScale4(totalPriceCents / 100 / quantity);
      }

      items.push({
        position: index + 1,
        rawDescription,
        storeCode,
        unit,
        quantity,
        unitPrice,
        totalPriceCents,
      });
    });

    return items;
  }

  private extractProductBoxCells(
    $: cheerio.CheerioAPI,
    $box: ReturnType<cheerio.CheerioAPI>,
  ): {
    num: string;
    description: string;
    quantity: string;
    unit: string;
    total: string;
  } {
    // DOM real: .toggle.box > .box-items > .box-item (label.label-mobile + span.value); a coluna .botao ("+") é ignorada.
    const $boxItems = $box.find('.box-item').not('.botao');
    if ($boxItems.length > 0) {
      const valuesByLabel = new Map<string, string>();
      const positionalValues: string[] = [];

      $boxItems.each((_, itemElement) => {
        const $item = $(itemElement);
        const value = this.normalizeWhitespace($item.find('span.value').first().text());
        const label = this.normalizeForMatch($item.find('label.label-mobile').first().text())
          .replace(TRAILING_COLON_REGEX, '')
          .trim();

        positionalValues.push(value);
        if (label && !valuesByLabel.has(label)) {
          valuesByLabel.set(label, value);
        }
      });

      return {
        num: this.findField(valuesByLabel, ['num.', 'num']) ?? positionalValues[0] ?? '',
        description: this.findField(valuesByLabel, ['descricao']) ?? positionalValues[1] ?? '',
        quantity: this.findField(valuesByLabel, ['qtd.', 'qtd']) ?? positionalValues[2] ?? '',
        unit: this.findField(valuesByLabel, ['unidade comercial']) ?? positionalValues[3] ?? '',
        total: this.findField(valuesByLabel, ['valor(r$)', 'valor (r$)']) ?? positionalValues[4] ?? '',
      };
    }

    const byClassNum = $box.find('.fixo-prod-serv-numero').first().text();
    const byClassDesc = $box.find('.fixo-prod-serv-descricao').first().text();
    const byClassQty = $box.find('.fixo-prod-serv-qtd').first().text();
    const byClassUnit = $box.find('.fixo-prod-serv-uc').first().text();
    const byClassTotal = $box.find('.fixo-prod-serv-vb').first().text();

    if (byClassDesc || byClassQty || byClassTotal) {
      return {
        num: this.normalizeWhitespace(byClassNum),
        description: this.normalizeWhitespace(byClassDesc),
        quantity: this.normalizeWhitespace(byClassQty),
        unit: this.normalizeWhitespace(byClassUnit),
        total: this.normalizeWhitespace(byClassTotal),
      };
    }

    const cells = this.extractRowCells($, $box);
    return {
      num: this.normalizeWhitespace(cells[0] ?? ''),
      description: this.normalizeWhitespace(cells[1] ?? ''),
      quantity: this.normalizeWhitespace(cells[2] ?? ''),
      unit: this.normalizeWhitespace(cells[3] ?? ''),
      total: this.normalizeWhitespace(cells[4] ?? ''),
    };
  }

  private findItemDetailContainer(
    $: cheerio.CheerioAPI,
    $box: ReturnType<cheerio.CheerioAPI>,
    itemNum: string,
    sequentialPosition: number,
  ): ReturnType<cheerio.CheerioAPI> | null {
    const byNum = $(`#toggle${itemNum}`);
    if (byNum.length > 0) {
      return byNum.first();
    }

    const bySeq = $(`#toggle${sequentialPosition}`);
    if (bySeq.length > 0) {
      return bySeq.first();
    }

    const nextToggable = $box.next('.toggable');
    if (nextToggable.length > 0) {
      return nextToggable.first();
    }

    return null;
  }

  private extractTotals(
    abaTotaisHtml: string,
    payableFallbackCents: number | null,
  ): {
    grossAmountCents: number;
    discountAmountCents: number;
    payableAmountCents: number;
    taxAmountCents: number;
  } {
    const $ = cheerio.load(abaTotaisHtml);
    const fields = this.extractLabelValueMap($, 'label.label-total', 'span.value-total');

    const rawPayable = this.findField(fields, ['valor total da nfe', 'valor total da nfce']);
    const payableAmountCents = rawPayable
      ? this.parseRequiredCents(rawPayable, 'payableAmountCents')
      : payableFallbackCents;
    if (payableAmountCents === null) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI payable amount is missing.');
    }

    const rawDiscount = this.findField(fields, ['valor total dos descontos', 'valor do desconto']);
    const discountAmountCents = rawDiscount ? this.parseRequiredCents(rawDiscount, 'discountAmountCents') : 0;

    const rawTax = this.findField(fields, ['valor aproximado dos tributos']);
    const taxAmountCents = rawTax ? this.parseRequiredCents(rawTax, 'taxAmountCents') : 0;

    const rawFreight = this.findField(fields, ['valor do frete']);
    const freightCents = rawFreight ? this.parseRequiredCents(rawFreight, 'freightCents') : 0;

    const rawInsurance = this.findField(fields, ['valor do seguro']);
    const insuranceCents = rawInsurance ? this.parseRequiredCents(rawInsurance, 'insuranceCents') : 0;

    const rawOtherExpenses = this.findField(fields, ['outras despesas acessorias']);
    const otherExpensesCents = rawOtherExpenses ? this.parseRequiredCents(rawOtherExpenses, 'otherExpensesCents') : 0;

    const otherChargesCents = freightCents + insuranceCents + otherExpensesCents;

    const rawProductsGross = this.findField(fields, ['valor total dos produtos']);
    const productsGrossCents = rawProductsGross
      ? this.parseRequiredCents(rawProductsGross, 'grossAmountCents')
      : payableAmountCents + discountAmountCents - otherChargesCents;

    const grossAmountCents = productsGrossCents + otherChargesCents;

    return {
      grossAmountCents,
      discountAmountCents,
      payableAmountCents,
      taxAmountCents,
    };
  }

  private extractPayments(abaCobrancaHtml: string): {
    payments: ParsedFiscalNotePaymentData[];
    changeAmountCents: number | null;
  } {
    const $ = cheerio.load(abaCobrancaHtml);
    const payments: ParsedFiscalNotePaymentData[] = [];

    $('.toggle.box').each((_, boxElement) => {
      const $box = $(boxElement);
      const cells = this.extractRowCells($, $box);
      if (cells.length === 0) {
        return;
      }

      const rawMethod = cells.length >= 3 ? cells[1] : cells[0];
      const rawAmount = cells.length >= 3 ? cells[2] : cells[1];

      const cleanedMethod = this.normalizeWhitespace(rawMethod ?? '')
        .replace(NUMERIC_CODE_PREFIX_REGEX, '')
        .trim();
      const methodLabel = this.truncate(cleanedMethod, FISCAL_NOTE_PAYMENT_METHOD_MAX_LENGTH);
      const amountCents = this.parsePtBrCents(rawAmount ?? '');

      if (!methodLabel || amountCents === null) {
        throw new FiscalNoteParseFailedError(`Malformed SEFAZ-PI payment block at position ${payments.length + 1}.`);
      }

      payments.push({
        position: payments.length + 1,
        methodLabel,
        amountCents,
      });
    });

    const rawChange = this.extractChangeRaw($);

    let changeAmountCents: number | null = null;
    if (rawChange) {
      const parsedChange = this.parsePtBrCents(rawChange);
      if (parsedChange === null) {
        throw new FiscalNoteParseFailedError('Invalid SEFAZ-PI change amount.');
      }
      changeAmountCents = parsedChange > 0 ? parsedChange : null;
    }

    return { payments, changeAmountCents };
  }

  private extractChangeRaw($: cheerio.CheerioAPI): string {
    // Mesmo container (label + span irmãos) via extractLabelValueMap.
    const sameContainerValue = this.findField(this.extractLabelValueMap($, 'label', 'span', $.root()), ['troco']);
    if (sameContainerValue) {
      return sameContainerValue;
    }

    // DOM real: label "Troco" e span.value ficam em linhas .box-items-cobr irmãs consecutivas.
    let siblingRowValue = '';
    $('label').each((_, element) => {
      if (siblingRowValue) {
        return;
      }

      const $label = $(element);
      const normalizedLabel = this.normalizeForMatch($label.text()).replace(TRAILING_COLON_REGEX, '').trim();
      if (normalizedLabel !== 'troco') {
        return;
      }

      siblingRowValue = this.normalizeWhitespace(
        $label.closest('.box-items-cobr').next('.box-items-cobr').find('span.value').first().text(),
      );
    });

    return siblingRowValue;
  }

  private extractLabelValueMap(
    $: cheerio.CheerioAPI,
    labelSelector: string,
    valueSelector: string,
    scope?: ReturnType<cheerio.CheerioAPI>,
  ): Map<string, string> {
    const map = new Map<string, string>();
    const $labels = scope ? scope.find(labelSelector) : $(labelSelector);

    $labels.each((_, element) => {
      const $label = $(element);
      const normalizedLabel = this.normalizeForMatch($label.text()).replace(TRAILING_COLON_REGEX, '').trim();
      if (!normalizedLabel) {
        return;
      }

      let $value = $label.nextUntil(labelSelector, valueSelector).first();
      if ($value.length === 0) {
        $value = $label.parent().find(valueSelector).first();
      }
      if ($value.length === 0 && valueSelector !== 'span') {
        $value = $label.nextUntil(labelSelector, 'span').first();
      }
      if ($value.length === 0 && valueSelector !== 'span') {
        $value = $label.parent().find('span').first();
      }

      const rawValue = this.normalizeWhitespace($value.text());
      if (!map.has(normalizedLabel)) {
        map.set(normalizedLabel, rawValue);
      }
    });

    return map;
  }

  private extractRowCells($: cheerio.CheerioAPI, $box: ReturnType<cheerio.CheerioAPI>): string[] {
    // DOM real da cobrança: .box-items-cobr > .box-item-cobr > span.value.
    const $cobrItems = $box.find('.box-item-cobr');
    if ($cobrItems.length > 0) {
      return $cobrItems.toArray().map(item => {
        const $value = $(item).find('span.value').first();
        return this.normalizeWhitespace($value.length > 0 ? $value.text() : $(item).text());
      });
    }

    const $rows = $box.find('tr');
    if ($rows.length > 0) {
      const $targetRow = $rows.last();
      return $targetRow
        .find('td')
        .toArray()
        .map(cell => this.normalizeWhitespace($(cell).text()));
    }

    const $tds = $box.find('td');
    if ($tds.length > 0) {
      return $tds.toArray().map(cell => this.normalizeWhitespace($(cell).text()));
    }

    return $box
      .children('div, span')
      .toArray()
      .map(child => this.normalizeWhitespace($(child).text()));
  }

  private findField(fields: Map<string, string>, keys: readonly string[]): string | undefined {
    for (const key of keys) {
      const exact = fields.get(key);
      if (exact !== undefined) {
        return exact;
      }
    }

    return undefined;
  }

  private parseIssuedAt(rawIssuedAt: string): { issuedAt: Date; issuedDate: DateOnlyString } {
    const match = ISSUED_AT_REGEX.exec(this.normalizeWhitespace(rawIssuedAt));
    if (!match) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI issuedAt timestamp format is invalid.');
    }

    const [, day, month, year, hour, minute, second, offset] = match;
    const dateOnlyCandidate = `${year}-${month}-${day}`;
    if (!isValidDateOnly(dateOnlyCandidate)) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI issued date is invalid.');
    }

    const hourNum = Number(hour);
    const minuteNum = Number(minute);
    const secondNum = Number(second);
    if (hourNum > 23 || minuteNum > 59 || secondNum > 59) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI issued time is invalid.');
    }

    const issuedDate = toDateOnly(dateOnlyCandidate);
    const issuedAt = new Date(`${dateOnlyCandidate}T${hour}:${minute}:${second}${offset ?? SEFAZ_PI_TIMEZONE_OFFSET}`);

    if (Number.isNaN(issuedAt.getTime())) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI issuedAt instant is invalid.');
    }

    return { issuedAt, issuedDate };
  }

  private validateIntegrity(input: {
    issuerName: string;
    issuerCnpj: string;
    items: ParsedFiscalNoteItemData[];
    payments: ParsedFiscalNotePaymentData[];
    grossAmountCents: number;
    discountAmountCents: number;
    payableAmountCents: number;
    taxAmountCents: number;
    changeAmountCents: number | null;
    number: string;
    series: string;
    issuedAt: Date;
    issuedDate: DateOnlyString;
  }): void {
    if (!input.issuerName || !FISCAL_NOTE_CNPJ_REGEX.test(input.issuerCnpj)) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI fiscal note issuer metadata is invalid.');
    }

    if (
      !input.number ||
      !input.series ||
      Number.isNaN(input.issuedAt.getTime()) ||
      !isValidDateOnly(input.issuedDate)
    ) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI fiscal note identification metadata is invalid.');
    }

    if (input.items.length < 1) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI fiscal note must contain at least one item.');
    }

    for (const item of input.items) {
      if (
        !item.rawDescription ||
        !item.unit ||
        !Number.isFinite(item.quantity) ||
        item.quantity <= 0 ||
        !Number.isFinite(item.unitPrice) ||
        item.unitPrice < 0 ||
        !Number.isSafeInteger(item.totalPriceCents) ||
        item.totalPriceCents < 0
      ) {
        throw new FiscalNoteParseFailedError(`Invalid parsed SEFAZ-PI item at position ${item.position}.`);
      }
    }

    const centsValues = [
      input.grossAmountCents,
      input.discountAmountCents,
      input.payableAmountCents,
      input.taxAmountCents,
      ...input.payments.map(payment => payment.amountCents),
      ...(input.changeAmountCents !== null ? [input.changeAmountCents] : []),
    ];

    for (const cents of centsValues) {
      if (!Number.isSafeInteger(cents) || cents < 0) {
        throw new FiscalNoteParseFailedError('Invalid negative or non-integer SEFAZ-PI monetary amount.');
      }
    }

    const arithmeticDiff = Math.abs(input.grossAmountCents - input.discountAmountCents - input.payableAmountCents);
    if (arithmeticDiff > FISCAL_NOTE_TOTAL_TOLERANCE_CENTS) {
      throw new FiscalNoteParseFailedError('SEFAZ-PI fiscal note totals failed arithmetic consistency check.');
    }
  }

  private parsePtBrDecimal(raw: string): number | null {
    const cleaned = this.normalizeWhitespace(raw).replace(/\s+/g, '');
    if (!cleaned || !PT_BR_DECIMAL_REGEX.test(cleaned)) {
      return null;
    }

    const [integerWithDots, fractionPart = ''] = cleaned.split(',');
    const integerPart = integerWithDots.replace(/\./g, '');
    if (
      integerPart.length > FISCAL_NOTE_DECIMAL_MAX_INTEGER_DIGITS ||
      fractionPart.length > SEFAZ_PI_DECIMAL_MAX_FRACTION_DIGITS
    ) {
      return null;
    }

    const normalized = fractionPart ? `${integerPart}.${fractionPart}` : integerPart;
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      return null;
    }

    return this.roundToScale4(parsed);
  }

  private roundToScale4(value: number): number {
    return Math.round(value * SCALE_4_FACTOR) / SCALE_4_FACTOR;
  }

  private parseRequiredCents(raw: string, fieldName: string): number {
    const parsed = this.parsePtBrCents(raw);
    if (parsed === null) {
      throw new FiscalNoteParseFailedError(`Invalid SEFAZ-PI monetary field: ${fieldName}.`);
    }

    return parsed;
  }

  private parsePtBrCents(raw: string): number | null {
    const cleaned = this.normalizeWhitespace(raw)
      .replace(/^R\$\s*/i, '')
      .replace(/\s+/g, '');

    if (!cleaned) {
      return null;
    }

    const match = PT_BR_MONEY_REGEX.exec(cleaned);
    if (!match) {
      return null;
    }

    const integerPart = match[1].replace(/\./g, '');
    const fractionalPart = (match[2] ?? '').padEnd(2, '0');
    const cents = Number(integerPart) * 100 + Number(fractionalPart);

    return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
  }

  private truncate(value: string, maxLength: number): string {
    const trimmed = this.normalizeWhitespace(value);
    return trimmed.length > maxLength ? trimmed.slice(0, maxLength).trim() : trimmed;
  }

  private normalizeWhitespace(value: string): string {
    return value
      .replace(/\u00a0/g, ' ')
      .replace(WHITESPACE_REGEX, ' ')
      .trim();
  }

  private normalizeForMatch(value: string): string {
    return this.normalizeWhitespace(value).normalize('NFD').replace(DIACRITICS_REGEX, '').toLowerCase();
  }
}
