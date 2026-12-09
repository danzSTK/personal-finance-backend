import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_MONEY_PRIVACY_STATE,
  parseStoredMoneyPrivacyPayload,
  useMoneyPrivacyStore,
} from '@/shared/stores/moneyPrivacy.store'
import { formatCurrencyFromCents } from '@/shared/utils/formatters'
import {
  MASKED_MONEY_VALUE,
  MONEY_PRIVACY_STORAGE_KEY,
  formatCustomMoneyDisplay,
  formatMoneyCentsDisplay,
  shouldMaskMoney,
} from '@/shared/utils/moneyPrivacy.utils'

function resetStoreAndStorage() {
  window.localStorage.clear()
  useMoneyPrivacyStore.setState({ ...DEFAULT_MONEY_PRIVACY_STATE })
}

describe('moneyPrivacy.store & utils', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    resetStoreAndStorage()
  })

  it('starts with default visible state and all privacy level', () => {
    const state = useMoneyPrivacyStore.getState()
    expect(state.isHidden).toBe(false)
    expect(state.privacyLevel).toBe('all')
  })

  it('updates state via toggleHidden, setHidden, and setPrivacyLevel and persists to localStorage', async () => {
    const store = useMoneyPrivacyStore.getState()

    store.toggleHidden()
    expect(useMoneyPrivacyStore.getState().isHidden).toBe(true)

    store.setPrivacyLevel('balances')
    expect(useMoneyPrivacyStore.getState().privacyLevel).toBe('balances')

    store.setHidden(false)
    expect(useMoneyPrivacyStore.getState().isHidden).toBe(false)

    store.setHidden(true)
    const raw = window.localStorage.getItem(MONEY_PRIVACY_STORAGE_KEY)
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string)).toMatchObject({
      state: {
        isHidden: true,
        privacyLevel: 'balances',
      },
    })
  })

  it('rehydrates safely from valid localStorage and falls back on corrupted JSON or invalid values', async () => {
    window.localStorage.setItem(
      MONEY_PRIVACY_STORAGE_KEY,
      JSON.stringify({
        state: { isHidden: true, privacyLevel: 'balances' },
        version: 0,
      })
    )

    await useMoneyPrivacyStore.persist.rehydrate()
    expect(useMoneyPrivacyStore.getState()).toMatchObject({
      isHidden: true,
      privacyLevel: 'balances',
    })

    window.localStorage.setItem(MONEY_PRIVACY_STORAGE_KEY, '{corrupted-json')
    await useMoneyPrivacyStore.persist.rehydrate()
    expect(useMoneyPrivacyStore.getState()).toMatchObject({
      isHidden: false,
      privacyLevel: 'all',
    })

    window.localStorage.setItem(
      MONEY_PRIVACY_STORAGE_KEY,
      JSON.stringify({
        state: { isHidden: 'not-a-boolean', privacyLevel: 'unknown-level' },
      })
    )
    await useMoneyPrivacyStore.persist.rehydrate()
    expect(useMoneyPrivacyStore.getState()).toMatchObject({
      isHidden: false,
      privacyLevel: 'all',
    })
  })

  it('does not throw when localStorage throws errors', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Storage denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage quota exceeded')
    })

    await expect(useMoneyPrivacyStore.persist.rehydrate()).resolves.toBeUndefined()
    expect(() => useMoneyPrivacyStore.getState().toggleHidden()).not.toThrow()
    expect(useMoneyPrivacyStore.getState().isHidden).toBe(true)
  })

  it('synchronizes state across tabs via window storage event', () => {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: MONEY_PRIVACY_STORAGE_KEY,
        newValue: JSON.stringify({
          state: { isHidden: true, privacyLevel: 'balances' },
        }),
      })
    )

    expect(useMoneyPrivacyStore.getState()).toMatchObject({
      isHidden: true,
      privacyLevel: 'balances',
    })

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'unrelated-key',
        newValue: JSON.stringify({
          state: { isHidden: false, privacyLevel: 'all' },
        }),
      })
    )

    expect(useMoneyPrivacyStore.getState()).toMatchObject({
      isHidden: true,
      privacyLevel: 'balances',
    })

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: MONEY_PRIVACY_STORAGE_KEY,
        newValue: null,
      })
    )

    expect(useMoneyPrivacyStore.getState()).toMatchObject({
      isHidden: false,
      privacyLevel: 'all',
    })
  })

  it('parses stored payloads defensively', () => {
    expect(parseStoredMoneyPrivacyPayload(null)).toBeNull()
    expect(parseStoredMoneyPrivacyPayload('invalid')).toEqual(
      DEFAULT_MONEY_PRIVACY_STATE
    )
    expect(parseStoredMoneyPrivacyPayload('123')).toEqual(
      DEFAULT_MONEY_PRIVACY_STATE
    )
    expect(
      parseStoredMoneyPrivacyPayload(
        JSON.stringify({ isHidden: true, privacyLevel: 'balances' })
      )
    ).toEqual({ isHidden: true, privacyLevel: 'balances' })
  })

  it('evaluates shouldMaskMoney across all levels and scopes', () => {
    expect(shouldMaskMoney(false, 'all', 'balance')).toBe(false)
    expect(shouldMaskMoney(false, 'all', 'detail')).toBe(false)
    expect(shouldMaskMoney(false, 'balances', 'balance')).toBe(false)
    expect(shouldMaskMoney(true, 'all', 'balance')).toBe(true)
    expect(shouldMaskMoney(true, 'all', 'detail')).toBe(true)
    expect(shouldMaskMoney(true, 'balances', 'balance')).toBe(true)
    expect(shouldMaskMoney(true, 'balances', 'detail')).toBe(false)
  })

  it('formats money cents display for visible and masked states with sign options', () => {
    expect(formatMoneyCentsDisplay(12500, false)).toBe(
      formatCurrencyFromCents(12500)
    )
    expect(formatMoneyCentsDisplay(null, false)).toBe(
      formatCurrencyFromCents(0)
    )
    expect(formatMoneyCentsDisplay(12500, true)).toBe(MASKED_MONEY_VALUE)
    expect(formatMoneyCentsDisplay(-12500, true)).toBe(
      `-${MASKED_MONEY_VALUE}`
    )
    expect(
      formatMoneyCentsDisplay(-12500, true, { minusChar: '−' })
    ).toBe(`−${MASKED_MONEY_VALUE}`)

    expect(
      formatMoneyCentsDisplay(10000, false, { sign: 'plus' })
    ).toBe(`+ ${formatCurrencyFromCents(10000)}`)
    expect(formatMoneyCentsDisplay(10000, true, { sign: 'plus' })).toBe(
      `+ ${MASKED_MONEY_VALUE}`
    )
    expect(
      formatMoneyCentsDisplay(10000, true, {
        sign: 'minus',
        minusChar: '−',
      })
    ).toBe(`− ${MASKED_MONEY_VALUE}`)
    expect(
      formatMoneyCentsDisplay(10000, true, {
        sign: 'plus',
        signSpacing: 'none',
      })
    ).toBe(`+${MASKED_MONEY_VALUE}`)

    expect(formatMoneyCentsDisplay(0, true, { sign: 'auto' })).toBe(
      MASKED_MONEY_VALUE
    )
    expect(formatMoneyCentsDisplay(500, true, { sign: 'auto' })).toBe(
      `+ ${MASKED_MONEY_VALUE}`
    )
    expect(formatMoneyCentsDisplay(-500, true, { sign: 'auto' })).toBe(
      `- ${MASKED_MONEY_VALUE}`
    )
  })

  it('formats custom money displays safely when masked and unmasked', () => {
    expect(formatCustomMoneyDisplay('R$ 12,345', false)).toBe('R$ 12,345')
    expect(formatCustomMoneyDisplay('R$ 12,345', true)).toBe(
      MASKED_MONEY_VALUE
    )
    expect(formatCustomMoneyDisplay('-R$ 12,345', true)).toBe(
      `-${MASKED_MONEY_VALUE}`
    )
    expect(
      formatCustomMoneyDisplay('R$ 12,345', true, {
        sign: 'auto',
        isNegative: true,
        minusChar: '−',
      })
    ).toBe(`− ${MASKED_MONEY_VALUE}`)
    expect(
      formatCustomMoneyDisplay('R$ 12,345', false, {
        sign: 'plus',
        signSpacing: 'none',
      })
    ).toBe('+R$ 12,345')
  })
})
