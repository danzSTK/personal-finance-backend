import { create } from 'zustand'
import { persist, type PersistStorage } from 'zustand/middleware'
import {
  MONEY_PRIVACY_STORAGE_KEY,
  type MoneyPrivacyLevel,
} from '@/shared/utils/moneyPrivacy.utils'

export interface PersistedMoneyPrivacyState {
  isHidden: boolean
  privacyLevel: MoneyPrivacyLevel
}

export interface MoneyPrivacyState extends PersistedMoneyPrivacyState {
  toggleHidden: () => void
  setHidden: (isHidden: boolean) => void
  setPrivacyLevel: (level: MoneyPrivacyLevel) => void
}

export const DEFAULT_MONEY_PRIVACY_STATE: PersistedMoneyPrivacyState = {
  isHidden: false,
  privacyLevel: 'all',
}

function isMoneyPrivacyLevel(value: unknown): value is MoneyPrivacyLevel {
  return value === 'all' || value === 'balances'
}

/**
 * Normalizes untrusted persisted data into a valid money privacy state,
 * falling back to safe defaults on missing or invalid fields.
 */
export function normalizeMoneyPrivacyState(
  candidate: unknown
): PersistedMoneyPrivacyState {
  if (typeof candidate !== 'object' || candidate === null) {
    return { ...DEFAULT_MONEY_PRIVACY_STATE }
  }

  const record = candidate as Record<string, unknown>

  return {
    isHidden:
      typeof record.isHidden === 'boolean'
        ? record.isHidden
        : DEFAULT_MONEY_PRIVACY_STATE.isHidden,
    privacyLevel: isMoneyPrivacyLevel(record.privacyLevel)
      ? record.privacyLevel
      : DEFAULT_MONEY_PRIVACY_STATE.privacyLevel,
  }
}

/**
 * Safely parses a raw localStorage payload (either Zustand's `{ state, version }`
 * envelope or a plain state object). Returns `null` when the payload is absent.
 */
export function parseStoredMoneyPrivacyPayload(
  rawValue: string | null
): PersistedMoneyPrivacyState | null {
  if (rawValue === null) {
    return null
  }

  try {
    const parsed: unknown = JSON.parse(rawValue)
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_MONEY_PRIVACY_STATE }
    }

    const envelope = parsed as { state?: unknown }
    if ('state' in envelope) {
      return normalizeMoneyPrivacyState(envelope.state)
    }

    return normalizeMoneyPrivacyState(parsed)
  } catch {
    return { ...DEFAULT_MONEY_PRIVACY_STATE }
  }
}

const safeMoneyPrivacyStorage: PersistStorage<PersistedMoneyPrivacyState> = {
  getItem: (name) => {
    if (typeof window === 'undefined') {
      return null
    }

    try {
      const rawValue = window.localStorage.getItem(name)
      const parsed = parseStoredMoneyPrivacyPayload(rawValue)
      if (parsed === null) {
        return null
      }

      return {
        state: parsed,
        version: 0,
      }
    } catch {
      return null
    }
  },
  setItem: (name, value) => {
    if (typeof window === 'undefined') {
      return
    }

    try {
      window.localStorage.setItem(
        name,
        JSON.stringify({
          state: normalizeMoneyPrivacyState(value.state),
          version: value.version ?? 0,
        })
      )
    } catch {
      // Ignore storage quota or restricted-mode errors without interrupting UI state.
    }
  },
  removeItem: (name) => {
    if (typeof window === 'undefined') {
      return
    }

    try {
      window.localStorage.removeItem(name)
    } catch {
      // Ignore restricted-mode storage errors safely.
    }
  },
}

/**
 * Global device-local store for monetary privacy preferences.
 */
export const useMoneyPrivacyStore = create<MoneyPrivacyState>()(
  persist(
    (set) => ({
      ...DEFAULT_MONEY_PRIVACY_STATE,
      toggleHidden: () =>
        set((state) => ({
          isHidden: !state.isHidden,
        })),
      setHidden: (isHidden) => set({ isHidden }),
      setPrivacyLevel: (privacyLevel) => set({ privacyLevel }),
    }),
    {
      name: MONEY_PRIVACY_STORAGE_KEY,
      storage: safeMoneyPrivacyStorage,
      partialize: (state): PersistedMoneyPrivacyState => ({
        isHidden: state.isHidden,
        privacyLevel: state.privacyLevel,
      }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...normalizeMoneyPrivacyState(persistedState),
      }),
    }
  )
)

// Synchronize device privacy preferences across open tabs in the same browser.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== MONEY_PRIVACY_STORAGE_KEY) {
      return
    }

    const nextState =
      parseStoredMoneyPrivacyPayload(event.newValue) ??
      DEFAULT_MONEY_PRIVACY_STATE

    useMoneyPrivacyStore.setState(nextState)
  })
}
