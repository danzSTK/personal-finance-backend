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

  it('?error=google_oauth_failed mostra a mensagem de vínculo e volta à Segurança', async () => {
    const view = render(
      <MemoryRouter initialEntries={['/auth/link?error=google_oauth_failed']}>
        <Routes>
          <Route path="/auth/link" element={<LinkProviderCallbackPage />} />
          <Route path="/settings/security" element={<p>security</p>} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => expect(view.getByText('security')).toBeInTheDocument())
    expect(toastMock).toHaveBeenCalledWith({
      variant: 'destructive',
      title: 'Falha ao vincular Google',
      description:
        'Não foi possível concluir o vínculo com o Google. Tente novamente.',
    })
  })
})
