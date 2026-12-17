import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '../types/auth.types';
import {
  AUTH_ROUTES,
  AUTH_SESSION_END_REASONS,
  AUTH_TAB_MESSAGE_TYPES,
  SIGN_IN_NOTICES,
} from '../constants/auth.constants';
import type { AuthSessionEndReason } from '../types/oauth.types';
import { authTabChannel } from '../utils/authTabSync';
import { useSignInNoticeStore } from './signInNotice.store';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  setAuth: (user: User) => void;
  setUser: (user: User | null) => void;
  updateUser: (user: Partial<User>) => void;
  logout: (reason?: AuthSessionEndReason) => void;
  clearAuth: () => void;
  setLoading: (loading: boolean) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isLoading: false,

      setAuth: (user) => {
        set({
          user,
          isAuthenticated: true,
          isLoading: false,
        });
      },

      setUser: (user) =>
        set({
          user,
          isAuthenticated: Boolean(user),
          isLoading: false,
        }),

      updateUser: (updates) =>
        set((state) => ({
          user: state.user ? { ...state.user, ...updates } : null,
        })),

      logout: (reason) => {
        // Só uma sessão que existia nesta aba é anunciada: o bootstrap de uma
        // aba já deslogada (refresh 401 em `/sign-in`) não pode derrubar as
        // outras, senão as abas se recarregam em ciclo.
        const wasAuthenticated = get().isAuthenticated;

        sessionStorage.clear();

        if (reason === AUTH_SESSION_END_REASONS.security) {
          useSignInNoticeStore
            .getState()
            .setNotice(SIGN_IN_NOTICES.sessionEndedSecurity);
        }

        if (wasAuthenticated) {
          authTabChannel?.post(
            reason
              ? { type: AUTH_TAB_MESSAGE_TYPES.sessionEnded, reason }
              : { type: AUTH_TAB_MESSAGE_TYPES.sessionEnded }
          );
        }

        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
        });
      },

      clearAuth: () =>
        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
        }),

      setLoading: (loading) => set({ isLoading: loading }),
    }),
    {
      name: 'auth-storage',
      storage: {
        getItem: (name) => {
          const value = sessionStorage.getItem(name);
          return value ? JSON.parse(value) : null;
        },
        setItem: (name, value) => {
          sessionStorage.setItem(name, JSON.stringify(value));
        },
        removeItem: (name) => {
          sessionStorage.removeItem(name);
        },
      },
    }
  )
);

// Sync logout entre abas; abas já deslogadas ignoram (preserva o formulário de login).
authTabChannel?.subscribe((message) => {
  if (
    message.type === AUTH_TAB_MESSAGE_TYPES.sessionEnded &&
    useAuthStore.getState().isAuthenticated
  ) {
    if (message.reason === AUTH_SESSION_END_REASONS.security) {
      useSignInNoticeStore
        .getState()
        .setNotice(SIGN_IN_NOTICES.sessionEndedSecurity);
    }

    // A aba recarrega em seguida: limpa só a sessão persistida, sem
    // re-renderizar esta página. Um `clearAuth()` aqui levaria a página que
    // está saindo até o login, que consumiria o aviso antes da recarga.
    useAuthStore.persist.clearStorage();
    window.location.href = AUTH_ROUTES.signInAlias;
  }
});
