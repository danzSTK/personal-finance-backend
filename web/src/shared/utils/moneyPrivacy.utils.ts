import { formatCurrencyFromCents } from '@/shared/utils/formatters'

export type MoneyPrivacyLevel = 'all' | 'balances'
export type MoneyPrivacyScope = 'balance' | 'detail'
export type MoneySignMode = 'none' | 'plus' | 'minus' | 'auto'
export type MoneyMinusChar = '-' | '−'
export type MoneySignSpacing = 'space' | 'none'

export interface FormatMoneyDisplayOptions {
  sign?: MoneySignMode
  minusChar?: MoneyMinusChar
  signSpacing?: MoneySignSpacing
}

export const MONEY_PRIVACY_STORAGE_KEY = 'danfy:money-privacy'
export const MASKED_MONEY_VALUE = 'R$ ****'
export const MASKED_MONEY_ARIA_LABEL = 'Valor oculto'
export const MASKED_MONEY_ACCESSIBLE_TEXT = 'valor oculto'

/**
 * Determines whether a monetary value should be masked given the active device
 * privacy settings and the semantic scope of the value.
 */
export function shouldMaskMoney(
  isHidden: boolean,
  privacyLevel: MoneyPrivacyLevel,
  scope: MoneyPrivacyScope = 'detail'
): boolean {
  if (!isHidden) {
    return false
  }

  if (privacyLevel === 'all') {
    return true
  }

  return scope === 'balance'
}

interface ApplyMoneySignParams {
  baseValue: string
  masked: boolean
  isNegative: boolean
  isZero: boolean
  sign: MoneySignMode
  minusChar: MoneyMinusChar
  signSpacing: MoneySignSpacing
}

function applyMoneySign({
  baseValue,
  masked,
  isNegative,
  isZero,
  sign,
  minusChar,
  signSpacing,
}: ApplyMoneySignParams): string {
  const separator = signSpacing === 'space' ? ' ' : ''

  if (sign === 'none') {
    if (!masked) {
      return baseValue
    }

    return isNegative ? `${minusChar}${baseValue}` : baseValue
  }

  if (sign === 'plus') {
    return `+${separator}${baseValue}`
  }

  if (sign === 'minus') {
    return `${minusChar}${separator}${baseValue}`
  }

  if (isZero) {
    return baseValue
  }

  if (isNegative) {
    return `${minusChar}${separator}${baseValue}`
  }

  return `+${separator}${baseValue}`
}

/**
 * Formats an integer cent value for display, applying the privacy mask and
 * optional explicit sign formatting while preserving currency semantics.
 */
export function formatMoneyCentsDisplay(
  cents: number | null | undefined,
  masked: boolean,
  options?: FormatMoneyDisplayOptions
): string {
  const sign = options?.sign ?? 'none'
  const minusChar = options?.minusChar ?? '-'
  const signSpacing = options?.signSpacing ?? 'space'

  const rawCents = cents ?? 0
  const safeCents = rawCents === 0 ? 0 : rawCents
  const isNegative = safeCents < 0
  const isZero = safeCents === 0

  let baseValue: string
  if (masked) {
    baseValue = MASKED_MONEY_VALUE
  } else if (sign === 'none') {
    baseValue = formatCurrencyFromCents(safeCents)
  } else {
    baseValue = formatCurrencyFromCents(Math.abs(safeCents))
  }

  return applyMoneySign({
    baseValue,
    masked,
    isNegative,
    isZero,
    sign,
    minusChar,
    signSpacing,
  })
}

/**
 * Formats an already-formatted monetary string (e.g. custom precision unit prices),
 * replacing digits with the fixed privacy mask when masked.
 */
export function formatCustomMoneyDisplay(
  formattedValue: string,
  masked: boolean,
  options?: Pick<
    FormatMoneyDisplayOptions,
    'sign' | 'minusChar' | 'signSpacing'
  > & { isNegative?: boolean }
): string {
  const sign = options?.sign ?? 'none'
  const minusChar = options?.minusChar ?? '-'
  const signSpacing = options?.signSpacing ?? 'space'
  const trimmed = formattedValue.trimStart()
  const inferredNegative = trimmed.startsWith('-') || trimmed.startsWith('−')
  const isNegative = options?.isNegative ?? inferredNegative

  return applyMoneySign({
    baseValue: masked ? MASKED_MONEY_VALUE : formattedValue,
    masked,
    isNegative,
    isZero: false,
    sign,
    minusChar,
    signSpacing,
  })
}
