import { parsePath, type Path } from 'react-router-dom'
import { z } from 'zod'
import { AUTH_UI_STORAGE_KEYS } from '../constants/auth.constants'

interface SignInLocationState {
  from: Partial<Path>
}

const internalPathSchema = z.string().regex(/^\/(?!\/)/)

const signInLocationStateSchema = z.object({
  from: z.object({
    pathname: internalPathSchema,
    search: z.string().default(''),
    hash: z.string().default(''),
  }),
})

/** Página privada que o guard guardou em `location.state.from`, com query e hash. */
export const resolvePrivateDestination = (
  state: unknown
): string | undefined => {
  const from = signInLocationStateSchema.safeParse(state).data?.from

  return from && `${from.pathname}${from.search}${from.hash}`
}

export const buildSignInState = (
  destination: string | undefined
): SignInLocationState | undefined =>
  destination ? { from: parsePath(destination) } : undefined

// O login com Google sai da SPA e perde o `location.state`; o destino atravessa o
// redirecionamento no `sessionStorage`, que é desta aba e é limpo no logout.
export const saveGoogleSignInDestination = (
  destination: string | undefined
): void => {
  if (destination) {
    sessionStorage.setItem(
      AUTH_UI_STORAGE_KEYS.googleSignInDestination,
      destination
    )
    return
  }

  sessionStorage.removeItem(AUTH_UI_STORAGE_KEYS.googleSignInDestination)
}

export const readGoogleSignInDestination = (): string | undefined =>
  internalPathSchema.safeParse(
    sessionStorage.getItem(AUTH_UI_STORAGE_KEYS.googleSignInDestination)
  ).data
