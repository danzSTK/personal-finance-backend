import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from './auth.api'
import type {
  ChangePasswordDto,
  LinkEmailDto,
  EmailVerificationConfirmDto,
  EmailVerificationConfirmResponse,
  EmailVerificationResendResponse,
  MessageResponse,
  SignInDto,
  SignUpDto,
  UpdateProfileDto,
  UpdateUsernameDto,
  UpdateUserAvatarResponse,
  User,
} from '../types'
import { parseChangePasswordResponse } from '../utils/changePassword'
import {
  parseMarkChangelogSeenResponse,
  resolveMonotonicChangelogSeenAt,
} from '../utils/changelogSeen'
import { useAuthStore } from '../stores/auth.store'
import { toast } from '@/shared/hooks/use-toast'
import {
  AUTH_API_ENDPOINTS,
  AUTH_QUERY_KEYS,
  AUTH_ROUTES,
} from '../constants/auth.constants'

export const useSignUp = () => {
  const setAuth = useAuthStore((state) => state.setAuth)

  return useMutation({
    mutationFn: async (dto: SignUpDto) => {
      await api.post(AUTH_API_ENDPOINTS.signUp, dto)
      const { data: user } = await api.get<User>(AUTH_API_ENDPOINTS.me)
      return user
    },
    onSuccess: (user) => {
      setAuth(user)
      toast({
        title: 'Conta criada com sucesso',
        description: `Bem-vindo, ${user.firstName ?? user.userName ?? user.email}`,
      })
    },
  })
}

export const useSignIn = () => {
  const setAuth = useAuthStore((state) => state.setAuth)

  return useMutation({
    mutationFn: async (dto: SignInDto) => {
      await api.post(AUTH_API_ENDPOINTS.signIn, dto)
      const { data: user } = await api.get<User>(AUTH_API_ENDPOINTS.me)
      return user
    },
    onSuccess: (user) => {
      setAuth(user)
      toast({
        title: 'Login realizado com sucesso',
        description: `Bem-vindo, ${user.firstName ?? user.userName ?? user.email}`,
      })
    },
  })
}

export const useLogout = () => {
  const navigate = useNavigate()
  const logout = useAuthStore((state) => state.logout)
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      await api.post<MessageResponse>(AUTH_API_ENDPOINTS.logout)
    },
    onSettled: () => {
      logout()
      queryClient.clear()
      // No mesmo passo do logout: sair por vontade própria não deixa destino para o
      // próximo login, que pode ser de outra pessoa.
      navigate(AUTH_ROUTES.signInAlias, { replace: true })
    },
  })
}

export const useConfirmEmailVerification = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (dto: EmailVerificationConfirmDto) => {
      const { data } = await api.post<EmailVerificationConfirmResponse>(
        AUTH_API_ENDPOINTS.emailVerificationConfirm,
        dto
      )

      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.user })
    },
  })
}

export const useResendEmailVerification = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<EmailVerificationResendResponse>(
        AUTH_API_ENDPOINTS.emailVerificationResend,
        {}
      )

      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.user })
      void queryClient.invalidateQueries({
        queryKey: AUTH_QUERY_KEYS.emailVerificationResendStatus,
      })
    },
  })
}

export const useRevokeSession = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (jti: string) => {
      await api.delete(`${AUTH_API_ENDPOINTS.sessions}/${jti}`)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: AUTH_QUERY_KEYS.sessions,
        exact: false,
      })
    },
  })
}

export const useLinkEmail = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (dto: LinkEmailDto) => {
      const { data } = await api.post<MessageResponse>(
        AUTH_API_ENDPOINTS.linkEmail,
        dto
      )
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.user })
    },
  })
}

export const useChangePassword = () =>
  useMutation({
    mutationFn: async (dto: ChangePasswordDto) => {
      const { data } = await api.post<unknown>(
        AUTH_API_ENDPOINTS.passwordChange,
        dto
      )
      const response = parseChangePasswordResponse(data)

      if (!response) {
        throw new Error('Invalid change password response')
      }

      return response
    },
    retry: false,
  })

export const useUpdateProfile = () => {
  const queryClient = useQueryClient()
  const setAuth = useAuthStore((state) => state.setAuth)

  return useMutation({
    mutationFn: async (dto: UpdateProfileDto) => {
      const { data } = await api.patch<User>(AUTH_API_ENDPOINTS.me, dto)
      return data
    },
    onSuccess: (user) => {
      queryClient.setQueryData(AUTH_QUERY_KEYS.user, user)
      setAuth(user)
    },
  })
}

export const useUpdateUsername = () => {
  const queryClient = useQueryClient()
  const setAuth = useAuthStore((state) => state.setAuth)

  return useMutation({
    mutationFn: async (dto: UpdateUsernameDto) => {
      const { data } = await api.put<User>(AUTH_API_ENDPOINTS.username, dto)
      return data
    },
    onSuccess: (user) => {
      queryClient.setQueryData(AUTH_QUERY_KEYS.user, user)
      setAuth(user)
    },
  })
}

export const useUpdateUserAvatar = () => {
  const queryClient = useQueryClient()
  const updateUser = useAuthStore((state) => state.updateUser)

  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData()
      formData.append('file', file)

      const { data } = await api.put<UpdateUserAvatarResponse>(
        AUTH_API_ENDPOINTS.userAvatar,
        formData,
        {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        }
      )

      return data
    },
    onSuccess: ({ url }) => {
      queryClient.setQueryData<User | undefined>(
        AUTH_QUERY_KEYS.user,
        (currentUser) =>
          currentUser ? { ...currentUser, avatarUrl: url } : currentUser
      )
      updateUser({ avatarUrl: url })
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.user })
    },
  })
}

export const useRemoveUserAvatar = () => {
  const queryClient = useQueryClient()
  const updateUser = useAuthStore((state) => state.updateUser)

  return useMutation({
    mutationFn: async () => {
      await api.delete(AUTH_API_ENDPOINTS.userAvatar)
    },
    onSuccess: () => {
      queryClient.setQueryData<User | undefined>(
        AUTH_QUERY_KEYS.user,
        (currentUser) =>
          currentUser ? { ...currentUser, avatarUrl: null } : currentUser
      )
      updateUser({ avatarUrl: null })
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.user })
    },
  })
}

export const useMarkChangelogSeen = () => {
  const queryClient = useQueryClient()
  const updateUser = useAuthStore((state) => state.updateUser)

  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<unknown>(
        AUTH_API_ENDPOINTS.markChangelogSeen
      )
      const parsed = parseMarkChangelogSeenResponse(data)

      if (!parsed) {
        throw new Error('Invalid mark changelog seen response')
      }

      return parsed
    },
    onSuccess: ({ lastChangelogSeenAt }) => {
      let resolvedSeenAt = lastChangelogSeenAt

      queryClient.setQueryData<User | undefined>(
        AUTH_QUERY_KEYS.user,
        (currentUser) => {
          if (!currentUser) {
            return currentUser
          }

          resolvedSeenAt = resolveMonotonicChangelogSeenAt(
            currentUser.lastChangelogSeenAt,
            lastChangelogSeenAt
          )

          return {
            ...currentUser,
            lastChangelogSeenAt: resolvedSeenAt,
          }
        }
      )

      const storeSeenAt = useAuthStore.getState().user?.lastChangelogSeenAt
      const nextStoreSeenAt = resolveMonotonicChangelogSeenAt(
        storeSeenAt,
        resolvedSeenAt
      )
      updateUser({ lastChangelogSeenAt: nextStoreSeenAt })
    },
    retry: false,
  })
}
