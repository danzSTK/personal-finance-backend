import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Navigate, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '../stores/auth.store'
import type { User } from '../types'
import { api } from './auth.api'
import { useLogout } from './mutations'

vi.mock('./auth.api', () => ({ api: { post: vi.fn() } }))

const ACTIVE_USER: User = {
  id: 'user-1',
  userName: 'daniel',
  email: 'daniel@danfy.app',
  avatarUrl: null,
  firstName: 'Daniel',
  lastName: 'Silva',
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  providers: [{ provider: 'EMAIL', linkedAt: '2026-01-01T00:00:00.000Z' }],
}

// Reproduz o guard: sem sessão, manda ao login guardando a página atual.
function GuardedPage() {
  const location = useLocation()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const logout = useLogout()

  if (location.pathname === '/sign-in') {
    return <p>sign-in:{JSON.stringify(location.state)}</p>
  }

  return isAuthenticated ? (
    <button onClick={() => logout.mutate()}>sair</button>
  ) : (
    <Navigate to="/sign-in" replace state={{ from: location }} />
  )
}

describe('useLogout', () => {
  beforeEach(() => {
    useAuthStore.getState().setAuth(ACTIVE_USER)
  })

  it.each([
    ['com a API respondendo', () => Promise.resolve({ data: {} })],
    ['mesmo se a API falhar', () => Promise.reject(new Error('rede'))],
  ])('sai sem deixar destino para o próximo login, %s', async (_, respond) => {
    vi.mocked(api.post).mockImplementation(respond)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter
          initialEntries={['/budgets?month=2026-11']}
          useTransitions={false}
        >
          <GuardedPage />
        </MemoryRouter>
      </QueryClientProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'sair' }))

    await waitFor(() =>
      expect(screen.getByText('sign-in:null')).toBeInTheDocument()
    )
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })
})
