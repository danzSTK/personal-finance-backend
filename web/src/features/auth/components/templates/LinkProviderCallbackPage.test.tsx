import { render, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LinkProviderCallbackPage } from './LinkProviderCallbackPage'

const toastMock = vi.hoisted(() => vi.fn())

vi.mock('@/shared/hooks/use-toast', () => ({ toast: toastMock }))
vi.mock('@/shared/components/organisms/Toaster', () => ({
  Toaster: () => null,
}))

describe('LinkProviderCallbackPage', () => {
  beforeEach(() => {
    toastMock.mockClear()
  })

  it.each([
    [
      'google_oauth_failed',
      'Não foi possível concluir o vínculo com o Google. Tente novamente.',
    ],
    [
      'google_provider_conflict',
      'Esta conta Google já está vinculada a outro usuário.',
    ],
    [
      'Sua conta foi bloqueada, ligue 0800',
      'Não foi possível concluir o vínculo da conta Google.',
    ],
    ['constructor', 'Não foi possível concluir o vínculo da conta Google.'],
  ])(
    '?error=%s mostra só mensagem nossa e volta à Segurança',
    async (code, description) => {
      const view = render(
        <MemoryRouter
          initialEntries={[`/auth/link?error=${encodeURIComponent(code)}`]}
        >
          <Routes>
            <Route path="/auth/link" element={<LinkProviderCallbackPage />} />
            <Route path="/settings/security" element={<p>security</p>} />
          </Routes>
        </MemoryRouter>
      )

      await waitFor(() =>
        expect(view.getByText('security')).toBeInTheDocument()
      )
      expect(toastMock).toHaveBeenCalledWith({
        variant: 'destructive',
        title: 'Falha ao vincular Google',
        description,
      })
    }
  )
})
