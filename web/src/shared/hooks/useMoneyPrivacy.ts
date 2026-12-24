import { useCallback } from 'react'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import { formatCurrencyFromCents } from '@/shared/utils/formatters'
import {
  MASKED_MONEY_ACCESSIBLE_TEXT,
  formatCustomMoneyDisplay,
  formatMoneyCentsDisplay,
  shouldMaskMoney,
  type FormatMoneyDisplayOptions,
  type MoneyPrivacyScope,
} from '@/shared/utils/moneyPrivacy.utils'

/**
 * Subscribes only to whether monetary values in the given scope should be masked,
 * avoiding unnecessary re-renders when privacy level changes while visible.
 */
export function useIsMoneyMasked(scope: MoneyPrivacyScope = 'detail'): boolean {
  return useMoneyPrivacyStore((state) =>
    shouldMaskMoney(state.isHidden, state.privacyLevel, scope)
  )
}

/**
 * Exposes device monetary privacy state and actions using individual Zustand selectors.
 */
export function useMoneyPrivacy() {
  const isHidden = useMoneyPrivacyStore((state) => state.isHidden)
  const privacyLevel = useMoneyPrivacyStore((state) => state.privacyLevel)
  const toggleHidden = useMoneyPrivacyStore((state) => state.toggleHidden)
  const setHidden = useMoneyPrivacyStore((state) => state.setHidden)
  const setPrivacyLevel = useMoneyPrivacyStore(
    (state) => state.setPrivacyLevel
  )

  return {
    isHidden,
    privacyLevel,
    toggleHidden,
    setHidden,
    setPrivacyLevel,
  }
}

/**
 * Exposes reactive monetary formatting helpers for places that require plain strings
 * (such as accessible labels, titles, and confirmation copy).
 */
export function useMoneyFormatter() {
  const isHidden = useMoneyPrivacyStore((state) => state.isHidden)
  const privacyLevel = useMoneyPrivacyStore((state) => state.privacyLevel)

  const isMasked = useCallback(
    (scope: MoneyPrivacyScope = 'detail') =>
      shouldMaskMoney(isHidden, privacyLevel, scope),
    [isHidden, privacyLevel]
  )

  const formatCents = useCallback(
    (
      cents: number | null | undefined,
      options?: FormatMoneyDisplayOptions & { scope?: MoneyPrivacyScope }
    ) => {
      const masked = shouldMaskMoney(isHidden, privacyLevel, options?.scope)
      return formatMoneyCentsDisplay(cents, masked, options)
    },
    [isHidden, privacyLevel]
  )

  const formatCustom = useCallback(
    (
      value: number,
      formatter: (value: number) => string,
      options?: FormatMoneyDisplayOptions & { scope?: MoneyPrivacyScope }
    ) => {
      const masked = shouldMaskMoney(isHidden, privacyLevel, options?.scope)
      return formatCustomMoneyDisplay(masked ? '' : formatter(value), masked, {
        ...options,
        isNegative: value < 0,
      })
    },
    [isHidden, privacyLevel]
  )

  const formatAccessibleCents = useCallback(
    (
      cents: number | null | undefined,
      scope: MoneyPrivacyScope = 'detail'
    ) => {
      if (shouldMaskMoney(isHidden, privacyLevel, scope)) {
        return MASKED_MONEY_ACCESSIBLE_TEXT
      }

      return formatCurrencyFromCents(cents)
    },
    [isHidden, privacyLevel]
  )

  return {
    isHidden,
    privacyLevel,
    isMasked,
    formatCents,
    formatCustom,
    formatAccessibleCents,
  }
}
