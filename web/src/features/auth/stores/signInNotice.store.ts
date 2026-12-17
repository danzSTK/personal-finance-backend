import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { AUTH_UI_STORAGE_KEYS } from '../constants/auth.constants'
import type { SignInNotice } from '../types/oauth.types'

export type { SignInNotice }

interface SignInNoticeState {
  notice: SignInNotice | null
  setNotice: (notice: SignInNotice) => void
  /** Devolve o aviso pendente e o limpa, para ser exibido uma única vez. */
  consumeNotice: () => SignInNotice | null
}

/**
 * Aviso a exibir na tela de login. Persistido em `sessionStorage` para
 * sobreviver ao recarregamento completo (`window.location.href`) na mesma aba.
 */
export const useSignInNoticeStore = create<SignInNoticeState>()(
  persist(
    (set, get) => ({
      notice: null,

      setNotice: (notice) => set({ notice }),

      consumeNotice: () => {
        const { notice } = get()

        if (notice !== null) {
          set({ notice: null })
        }

        return notice
      },
    }),
    {
      name: AUTH_UI_STORAGE_KEYS.signInNotice,
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({ notice: state.notice }),
    }
  )
)
