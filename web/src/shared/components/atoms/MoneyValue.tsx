import { useIsMoneyMasked } from '@/shared/hooks/useMoneyPrivacy'
import { cn } from '@/shared/lib/utils'
import {
  MASKED_MONEY_ARIA_LABEL,
  formatCustomMoneyDisplay,
  formatMoneyCentsDisplay,
  type MoneyMinusChar,
  type MoneyPrivacyScope,
  type MoneySignMode,
  type MoneySignSpacing,
} from '@/shared/utils/moneyPrivacy.utils'

export interface MoneyValueProps {
  cents?: number | null | undefined
  formattedValue?: string
  isNegative?: boolean
  scope?: MoneyPrivacyScope
  sign?: MoneySignMode
  minusChar?: MoneyMinusChar
  signSpacing?: MoneySignSpacing
  className?: string
}

/**
 * Atomic monetary display primitive that applies tabular numerals and masks real
 * digits in both visual text and accessible labels when privacy mode is active.
 */
export function MoneyValue({
  cents,
  formattedValue,
  isNegative,
  scope = 'detail',
  sign,
  minusChar,
  signSpacing,
  className,
}: MoneyValueProps) {
  const isMasked = useIsMoneyMasked(scope)

  const displayText =
    formattedValue !== undefined
      ? formatCustomMoneyDisplay(formattedValue, isMasked, {
          sign,
          minusChar,
          signSpacing,
          isNegative,
        })
      : formatMoneyCentsDisplay(cents, isMasked, {
          sign,
          minusChar,
          signSpacing,
        })

  return (
    <span
      className={cn('numeric', className)}
      data-money-masked={isMasked ? 'true' : 'false'}
      aria-label={isMasked ? MASKED_MONEY_ARIA_LABEL : undefined}
    >
      {displayText}
    </span>
  )
}
